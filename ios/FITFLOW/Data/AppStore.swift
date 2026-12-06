import Foundation
import Observation

struct SessionRef: Identifiable, Equatable { let id: ID }

struct Toast: Identifiable {
    enum Kind { case success, info, error }
    let id = UUID()
    var kind: Kind
    var text: String
    var actionLabel: String?
    var action: (() -> Void)?
}

/// The app's single source of truth. Changes apply to memory at once (optimistic) and are then
/// persisted, one at a time and in order, to the device file or to Supabase. A failed write is
/// rolled back and reported.
@MainActor
@Observable
final class AppStore {
    enum Phase: Equatable { case loading, needsAuth, ready, failed(String) }

    var phase: Phase = .loading
    var data = Snapshot()
    var toast: Toast?
    /// A workout that was just finished: the app shows its summary once.
    var finishedSession: SessionRef?
    var syncing = false

    private(set) var backend: Backend = LocalBackend()
    private(set) var supabase: SupabaseClient?
    @ObservationIgnored private var queue: Task<Void, Never>?
    @ObservationIgnored private var afterChangeWork: Task<Void, Never>?

    var userId: ID { backend.userId }
    var isCloud: Bool { backend.isRemote }
    var profile: Profile? { data.profile }

    // MARK: Startup and sync

    func start() async {
        if let cfg = SupabaseConfig.load() {
            let client = SupabaseClient(config: cfg)
            supabase = client
            guard client.isSignedIn else { phase = .needsAuth; return }
            backend = SupabaseBackend(client: client)
        } else {
            backend = LocalBackend()
        }
        await reload()
    }

    func reload() async {
        syncing = true
        defer { syncing = false }
        do {
            data = try await backend.loadAll()
            phase = .ready
            applyWidgetActions()
            #if DEBUG
            DemoData.seedIfNeeded(self)
            #endif
            applyPlanProgression()
            scheduleAfterChange()
        } catch {
            if case BackendError.http(let code, _) = error, code == 401 || code == 403 {
                supabase?.signOut()
                phase = .needsAuth
            } else if data.profile == nil {
                phase = .failed(error.localizedDescription)
            } else {
                show(.error, error.localizedDescription)
            }
        }
    }

    /// Point the app at a Supabase project (nil = keep everything on this device).
    func configureCloud(_ cfg: SupabaseConfig?) async {
        SupabaseConfig.save(cfg)
        supabase?.signOut()
        supabase = nil
        phase = .loading
        await start()
    }

    func signIn(email: String, password: String, create: Bool) async throws {
        guard let client = supabase else { throw BackendError.badConfig }
        if create { try await client.signUp(email: email, password: password) }
        else { try await client.signIn(email: email, password: password) }
        backend = SupabaseBackend(client: client)
        phase = .loading
        await reload()
    }

    func signOut() {
        supabase?.signOut()
        data = Snapshot()
        phase = .needsAuth
    }

    /// Copy what is stored on this device into the signed-in account.
    func uploadLocalData() async {
        guard isCloud else { return }
        do {
            var local = try await LocalBackend().loadAll()
            guard local.profile != nil || !local.isEmpty else { show(.info, "אין נתונים מקומיים להעלאה."); return }
            local.reassignOwner(userId)
            syncing = true
            defer { syncing = false }
            if let p = local.profile, data.profile == nil { try await backend.saveProfile(p, snapshot: local) }
            // Parents before children, so foreign keys hold.
            let order: [Table] = [.nutrition_plans, .meals, .food_items, .food_catalog, .nutrition_logs, .exercises, .workout_plans,
                                  .workout_days, .workout_day_exercises, .workout_sessions, .workout_sets, .personal_records,
                                  .body_measurements, .water_logs, .reminders, .daily_habits, .schedule_overrides]
            for t in order { try await backend.upsert(t, rows: local.rows(t), snapshot: local) }
            await reload()
            show(.success, "הנתונים מהמכשיר הועלו לחשבון.")
        } catch {
            show(.error, error.localizedDescription)
        }
    }

    // MARK: Writes

    /// Insert or update rows of one table.
    func upsert<T: OwnedRow>(_ kp: WritableKeyPath<Snapshot, [T]>, _ table: Table, _ rows: [T]) {
        guard !rows.isEmpty else { return }
        let before = data[keyPath: kp]
        var list = before
        for var r in rows {
            r.user_id = userId
            if let i = list.firstIndex(where: { $0.id == r.id }) { list[i] = r } else { list.append(r) }
        }
        data[keyPath: kp] = list
        let json = rows.map { row -> [String: Any] in
            var r = row
            r.user_id = userId
            return JSONRow.object(r)
        }
        persist(rollback: { $0.data[keyPath: kp] = before }) { backend, snap in
            try await backend.upsert(table, rows: json, snapshot: snap)
        }
    }

    func upsert<T: OwnedRow>(_ kp: WritableKeyPath<Snapshot, [T]>, _ table: Table, _ row: T) {
        upsert(kp, table, [row])
    }

    func remove<T: OwnedRow>(_ kp: WritableKeyPath<Snapshot, [T]>, _ table: Table, ids: [ID]) {
        guard !ids.isEmpty else { return }
        let before = data[keyPath: kp]
        data[keyPath: kp] = before.filter { !ids.contains($0.id) }
        persist(rollback: { $0.data[keyPath: kp] = before }) { backend, snap in
            try await backend.delete(table, ids: ids, snapshot: snap)
        }
    }

    func saveProfile(_ p: Profile) {
        var p = p
        p.id = isCloud ? userId : "local"
        p.updated_at = Clock.nowISO()
        let before = data.profile
        data.profile = p
        persist(rollback: { $0.data.profile = before }) { backend, snap in
            try await backend.saveProfile(p, snapshot: snap)
        }
    }

    /// Runs writes strictly in order; each sees the snapshot as it was when it was made.
    private func persist(rollback: @escaping (AppStore) -> Void, _ op: @escaping (Backend, Snapshot) async throws -> Void) {
        let snap = data
        let backend = self.backend
        let previous = queue
        queue = Task { [weak self] in
            await previous?.value
            do {
                try await op(backend, snap)
            } catch {
                guard let self else { return }
                rollback(self)
                self.show(.error, "השמירה נכשלה: \(error.localizedDescription)")
            }
        }
        scheduleAfterChange()
    }

    // MARK: Side effects of a change

    private func scheduleAfterChange() {
        afterChangeWork?.cancel()
        afterChangeWork = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 800_000_000)
            guard let self, !Task.isCancelled else { return }
            WidgetBridge.update(self.data)
            LiveActivityBridge.sync(self.data)
            await Notifications.reschedule(self.data)
        }
    }

    // MARK: Toasts

    func show(_ kind: Toast.Kind, _ text: String, actionLabel: String? = nil, action: (() -> Void)? = nil) {
        let t = Toast(kind: kind, text: text, actionLabel: actionLabel, action: action)
        toast = t
        Haptics.notify(kind)
        Task { [weak self] in
            try? await Task.sleep(nanoseconds: 4_000_000_000)
            if self?.toast?.id == t.id { self?.toast = nil }
        }
    }

    func wipeLocal() {
        LocalBackend().wipe()
        data = Snapshot()
    }
}
