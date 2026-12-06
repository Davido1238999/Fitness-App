import SwiftUI

/// Sign-in to the same Supabase account the website uses, so both show the same data.
struct AuthView: View {
    @Environment(AppStore.self) private var app
    @State private var email = ""
    @State private var password = ""
    @State private var create = false
    @State private var busy = false
    @State private var error: String?
    @State private var showCloud = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("התחברות").font(.system(size: 32, weight: .bold)).padding(.top, 40)
                Text("אותו חשבון כמו באתר. כל שינוי כאן מופיע שם, ולהפך.").foregroundStyle(Theme.fg2)
                Field(label: "אימייל", text: $email, keyboard: .emailAddress)
                    .textInputAutocapitalization(.never).autocorrectionDisabled()
                VStack(alignment: .leading, spacing: 6) {
                    Text("סיסמה").font(.system(size: 13)).foregroundStyle(Theme.fg2)
                    SecureField("", text: $password)
                        .padding(.horizontal, 12).frame(minHeight: 44)
                        .background(Theme.s2, in: RoundedRectangle(cornerRadius: Theme.rControl))
                        .overlay(RoundedRectangle(cornerRadius: Theme.rControl).stroke(Theme.line))
                }
                if let error { Text(error).foregroundStyle(Theme.danger).font(.system(size: 14)) }
                Button(busy ? "רגע…" : create ? "יצירת חשבון" : "התחברות") { submit() }
                    .buttonStyle(.primary).disabled(busy || email.isEmpty || password.count < 6)
                Button(create ? "כבר יש לי חשבון" : "אין לי חשבון, צור אחד") { create.toggle() }
                    .frame(maxWidth: .infinity).foregroundStyle(Theme.lime)
                Divider().overlay(Theme.line).padding(.vertical, 8)
                Button("הגדרות סנכרון") { showCloud = true }.buttonStyle(.secondary)
                Button("עבוד על המכשיר בלבד") { Task { await app.configureCloud(nil) } }.buttonStyle(.secondary)
            }
            .padding(24)
        }
        .sheet(isPresented: $showCloud) { CloudSettingsView() }
    }

    private func submit() {
        busy = true; error = nil
        Task {
            do { try await app.signIn(email: email.trimmingCharacters(in: .whitespaces), password: password, create: create) }
            catch { self.error = error.localizedDescription }
            busy = false
        }
    }
}

/// Supabase project address and public (anon) key: the same two values the website uses
/// (NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY). The anon key is public by design;
/// Row Level Security limits every request to the signed-in user's own rows.
struct CloudSettingsView: View {
    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var url = SupabaseConfig.load()?.url ?? ""
    @State private var key = SupabaseConfig.load()?.anonKey ?? ""
    @State private var site = UserDefaults.standard.string(forKey: "fitflow.site") ?? "https://davidfit.netlify.app"

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Card {
                        SectionTitle("סנכרון עם האתר")
                        Text("הדבק את הערכים מ-Supabase (Project Settings ← API). אותם ערכים מוגדרים באתר ב-Netlify.")
                            .font(.system(size: 14)).foregroundStyle(Theme.fg2)
                        Field(label: "Project URL", text: $url, keyboard: .URL, placeholder: "https://xxxx.supabase.co")
                            .textInputAutocapitalization(.never).autocorrectionDisabled()
                        Field(label: "anon public key", text: $key, placeholder: "eyJ…")
                            .textInputAutocapitalization(.never).autocorrectionDisabled()
                    }
                    Card {
                        SectionTitle("כתובת האתר")
                        Text("משמשת לייבוא חכם של תפריטים ותוכניות אימון.").font(.system(size: 14)).foregroundStyle(Theme.fg2)
                        Field(label: "", text: $site, keyboard: .URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                    }
                    Button("שמירה והתחברות") {
                        UserDefaults.standard.set(site, forKey: "fitflow.site")
                        let cfg = SupabaseConfig(url: url.trimmingCharacters(in: .whitespaces), anonKey: key.trimmingCharacters(in: .whitespacesAndNewlines))
                        Task { await app.configureCloud(cfg.baseURL == nil || cfg.anonKey.isEmpty ? nil : cfg) }
                        dismiss()
                    }
                    .buttonStyle(.primary)
                    if SupabaseConfig.load() != nil {
                        Button("ניתוק מהענן (הנתונים נשארים בענן)") {
                            Task { await app.configureCloud(nil) }
                            dismiss()
                        }
                        .buttonStyle(SecondaryButtonStyle(tint: Theme.danger))
                    }
                }
                .padding(16)
            }
            .background(Theme.bg)
            .navigationTitle("סנכרון")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("סגירה") { dismiss() } } }
        }
    }
}
