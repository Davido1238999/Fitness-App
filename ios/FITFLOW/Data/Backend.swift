import Foundation
import Security

/// Where the data lives: a file on the device, or the user's Supabase project.
protocol Backend {
    var userId: ID { get }
    var isRemote: Bool { get }
    func loadAll() async throws -> Snapshot
    /// Persist the given rows of one table (insert or update by id).
    func upsert(_ table: Table, rows: [[String: Any]], snapshot: Snapshot) async throws
    func delete(_ table: Table, ids: [ID], snapshot: Snapshot) async throws
    func saveProfile(_ profile: Profile, snapshot: Snapshot) async throws
}

// MARK: - Local (device only)

/// Keeps the whole snapshot as one JSON file in Application Support (backed up with the device).
final class LocalBackend: Backend {
    let userId: ID = "local"
    let isRemote = false
    private let url: URL

    init() {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        url = dir.appendingPathComponent("fitflow.json")
    }

    func loadAll() async throws -> Snapshot {
        guard let data = try? Data(contentsOf: url) else { return Snapshot() }
        return try JSONDecoder().decode(Snapshot.self, from: data)
    }

    // The store has already applied the change; writing the snapshot persists it.
    func upsert(_ table: Table, rows: [[String: Any]], snapshot: Snapshot) async throws { try write(snapshot) }
    func delete(_ table: Table, ids: [ID], snapshot: Snapshot) async throws { try write(snapshot) }
    func saveProfile(_ profile: Profile, snapshot: Snapshot) async throws { try write(snapshot) }

    private func write(_ s: Snapshot) throws {
        let data = try JSONEncoder().encode(s)
        try data.write(to: url, options: [.atomic, .completeFileProtection])
    }

    func wipe() { try? FileManager.default.removeItem(at: url) }
}

// MARK: - Supabase

struct SupabaseConfig: Codable, Equatable {
    var url: String
    var anonKey: String

    var baseURL: URL? { URL(string: url.trimmingCharacters(in: .whitespacesAndNewlines).trimmingCharacters(in: CharacterSet(charactersIn: "/"))) }

    private static let key = "fitflow.supabase"
    static func load() -> SupabaseConfig? {
        guard let d = UserDefaults.standard.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(SupabaseConfig.self, from: d)
    }
    static func save(_ c: SupabaseConfig?) {
        if let c, let d = try? JSONEncoder().encode(c) { UserDefaults.standard.set(d, forKey: key) }
        else { UserDefaults.standard.removeObject(forKey: key) }
    }
}

struct AuthSession: Codable {
    var access_token: String
    var refresh_token: String
    var expires_at: Double       // seconds since 1970
    var user_id: ID
    var email: String?
}

enum BackendError: LocalizedError {
    case badConfig
    case http(Int, String)
    case needsEmailConfirmation

    var errorDescription: String? {
        switch self {
        case .badConfig: return "כתובת Supabase לא תקינה."
        case .needsEmailConfirmation: return "נשלח אליך מייל אישור. אשר אותו ואז התחבר."
        case let .http(code, msg):
            if code == 400 && msg.contains("Invalid login") { return "אימייל או סיסמה שגויים." }
            if code == 401 || code == 403 { return "ההתחברות פגה. התחבר מחדש." }
            return "שגיאת שרת (\(code)): \(msg.prefix(160))"
        }
    }
}

/// Minimal Supabase client over plain HTTPS: GoTrue for auth, PostgREST for rows.
/// Row Level Security on the server limits every request to the signed-in user's rows.
final class SupabaseClient {
    let config: SupabaseConfig
    private(set) var session: AuthSession?

    init(config: SupabaseConfig) {
        self.config = config
        session = Keychain.loadSession()
    }

    var isSignedIn: Bool { session != nil }

    // Auth

    func signIn(email: String, password: String) async throws {
        let json = try await auth(path: "token?grant_type=password", body: ["email": email, "password": password])
        try adopt(json)
    }

    func signUp(email: String, password: String) async throws {
        let json = try await auth(path: "signup", body: ["email": email, "password": password])
        if json["access_token"] == nil { throw BackendError.needsEmailConfirmation }
        try adopt(json)
    }

    func signOut() {
        session = nil
        Keychain.saveSession(nil)
    }

    private func refreshIfNeeded() async throws {
        guard let s = session, Date().timeIntervalSince1970 > s.expires_at - 60 else { return }
        let json = try await auth(path: "token?grant_type=refresh_token", body: ["refresh_token": s.refresh_token])
        try adopt(json)
    }

    private func adopt(_ json: [String: Any]) throws {
        guard let access = json["access_token"] as? String, let refresh = json["refresh_token"] as? String,
              let user = json["user"] as? [String: Any], let uid = user["id"] as? String else {
            throw BackendError.http(500, "unexpected auth response")
        }
        let expiresIn = (json["expires_in"] as? Double) ?? Double(json["expires_in"] as? Int ?? 3600)
        let s = AuthSession(access_token: access, refresh_token: refresh, expires_at: Date().timeIntervalSince1970 + expiresIn,
                            user_id: uid, email: user["email"] as? String)
        session = s
        Keychain.saveSession(s)
    }

    private func auth(path: String, body: [String: String]) async throws -> [String: Any] {
        guard let base = config.baseURL, let url = URL(string: "\(base.absoluteString)/auth/v1/\(path)") else { throw BackendError.badConfig }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue(config.anonKey, forHTTPHeaderField: "apikey")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, resp) = try await URLSession.shared.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        guard (200..<300).contains(code) else {
            let msg = (json["error_description"] as? String) ?? (json["msg"] as? String) ?? (json["message"] as? String) ?? String(decoding: data, as: UTF8.self)
            throw BackendError.http(code, msg)
        }
        return json
    }

    // Rows

    func request(_ method: String, _ path: String, query: [URLQueryItem] = [], body: Data? = nil, prefer: String? = nil) async throws -> Data {
        try await refreshIfNeeded()
        guard let base = config.baseURL, var comps = URLComponents(string: "\(base.absoluteString)/rest/v1/\(path)") else { throw BackendError.badConfig }
        if !query.isEmpty { comps.queryItems = query }
        guard let url = comps.url else { throw BackendError.badConfig }
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.setValue(config.anonKey, forHTTPHeaderField: "apikey")
        req.setValue("Bearer \(session?.access_token ?? config.anonKey)", forHTTPHeaderField: "Authorization")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if let prefer { req.setValue(prefer, forHTTPHeaderField: "Prefer") }
        req.httpBody = body
        let (data, resp) = try await URLSession.shared.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else { throw BackendError.http(code, String(decoding: data, as: UTF8.self)) }
        return data
    }

    /// Every row of a table, 1000 at a time (PostgREST's default page size).
    func fetchAll(_ table: String, filter: [URLQueryItem] = []) async throws -> Data {
        var all: [Any] = []
        var offset = 0
        while true {
            let data = try await request("GET", table, query: [URLQueryItem(name: "select", value: "*")] + filter + [
                URLQueryItem(name: "limit", value: "1000"), URLQueryItem(name: "offset", value: String(offset)),
            ])
            let page = (try JSONSerialization.jsonObject(with: data) as? [Any]) ?? []
            all.append(contentsOf: page)
            if page.count < 1000 { break }
            offset += 1000
        }
        return try JSONSerialization.data(withJSONObject: all)
    }
}

final class SupabaseBackend: Backend {
    let client: SupabaseClient
    let isRemote = true
    var userId: ID { client.session?.user_id ?? "" }

    init(client: SupabaseClient) { self.client = client }

    func loadAll() async throws -> Snapshot {
        var s = Snapshot()
        let dec = JSONDecoder()
        let client = self.client
        func load<T: Decodable>(_ t: Table) async throws -> [T] {
            let data = try await client.fetchAll(t.rawValue)
            return try dec.decode([T].self, from: data)
        }
        let profileData = try await client.fetchAll("users_profiles", filter: [URLQueryItem(name: "id", value: "eq.\(userId)")])
        let profiles = try dec.decode([Profile].self, from: profileData)
        s.profile = profiles.first
        s.nutrition_plans = try await load(.nutrition_plans)
        s.meals = try await load(.meals)
        s.food_items = try await load(.food_items)
        s.food_catalog = try await load(.food_catalog)
        s.nutrition_logs = try await load(.nutrition_logs)
        s.workout_plans = try await load(.workout_plans)
        s.workout_days = try await load(.workout_days)
        s.workout_day_exercises = try await load(.workout_day_exercises)
        s.exercises = try await load(.exercises)
        s.workout_sessions = try await load(.workout_sessions)
        s.workout_sets = try await load(.workout_sets)
        s.body_measurements = try await load(.body_measurements)
        s.water_logs = try await load(.water_logs)
        s.reminders = try await load(.reminders)
        s.daily_habits = try await load(.daily_habits)
        s.personal_records = try await load(.personal_records)
        s.schedule_overrides = try await load(.schedule_overrides)
        return s
    }

    func upsert(_ table: Table, rows: [[String: Any]], snapshot: Snapshot) async throws {
        guard !rows.isEmpty else { return }
        let body = try JSONSerialization.data(withJSONObject: rows)
        _ = try await client.request("POST", table.rawValue, body: body, prefer: "resolution=merge-duplicates,return=minimal")
    }

    func delete(_ table: Table, ids: [ID], snapshot: Snapshot) async throws {
        guard !ids.isEmpty else { return }
        let list = ids.map { "\"\($0)\"" }.joined(separator: ",")
        _ = try await client.request("DELETE", table.rawValue, query: [URLQueryItem(name: "id", value: "in.(\(list))")], prefer: "return=minimal")
    }

    func saveProfile(_ profile: Profile, snapshot: Snapshot) async throws {
        let body = try JSONSerialization.data(withJSONObject: [JSONRow.object(profile)])
        _ = try await client.request("POST", "users_profiles", body: body, prefer: "resolution=merge-duplicates,return=minimal")
    }
}

// MARK: - Keychain

enum Keychain {
    private static let service = "fitflow.auth"

    static func saveSession(_ s: AuthSession?) {
        let base: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service]
        SecItemDelete(base as CFDictionary)
        guard let s, let data = try? JSONEncoder().encode(s) else { return }
        var add = base
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(add as CFDictionary, nil)
    }

    static func loadSession() -> AuthSession? {
        let q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
            kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        return try? JSONDecoder().decode(AuthSession.self, from: data)
    }
}
