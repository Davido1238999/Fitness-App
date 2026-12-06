import SwiftUI

struct ProfileView: View {
    @Environment(AppStore.self) private var app
    @State private var showCloud = false
    @State private var showTargets = false
    @State private var confirmWipe = false
    @State private var healthOn = Health.shared.enabled
    @State private var showPaywall = false
    @State private var showManage = false

    var body: some View {
        NavigationStack {
            Form {
                ProSection(showPaywall: $showPaywall, showManage: $showManage)
                if let p = app.profile {
                    Section("פרטים") {
                        TextField("שם", text: bind(\.display_name, p))
                        num("גיל", intBinding({ p.age }, { v in app.updateProfile { $0.age = v } }))
                        num("גובה (ס״מ)", numberBinding({ p.height_cm }, { v in app.updateProfile { $0.height_cm = v } }))
                        num("משקל נוכחי (ק״ג)", numberBinding({ p.current_weight_kg }, { v in app.updateProfile { $0.current_weight_kg = v } }))
                        num("משקל יעד (ק״ג)", numberBinding({ p.target_weight_kg }, { v in app.updateProfile { $0.target_weight_kg = v } }))
                        picker("מטרה", Labels.goal, p.goal) { v in app.updateProfile { $0.goal = v } }
                        picker("רמת פעילות", Labels.activity, p.activity_level) { v in app.updateProfile { $0.activity_level = v } }
                        picker("ניסיון", Labels.experience, p.experience) { v in app.updateProfile { $0.experience = v } }
                    }
                    Section {
                        HStack { Text("קלוריות"); Spacer(); Text(p.calorie_target.map { "\($0)" } ?? "לא הוגדר").foregroundStyle(Theme.fg2) }
                        HStack { Text("חלבון / פחמימה / שומן"); Spacer()
                            Text([p.protein_target_g, p.carbs_target_g, p.fat_target_g].map { $0.map(String.init) ?? "—" }.joined(separator: " / ")).foregroundStyle(Theme.fg2) }
                        num("יעד מים (מ״ל)", intBinding({ p.water_goal_ml }, { v in app.updateProfile { $0.water_goal_ml = v ?? 2500 } }))
                        Button("עריכת יעדים ומחשבון") { showTargets = true }
                    } header: { Text("יעדים יומיים") }
                    Section("תזכורות") {
                        ForEach(["meal", "workout", "water", "rest", "weigh_in", "weekly"], id: \.self) { k in
                            Toggle(Labels.reminder[k] ?? k, isOn: Binding(get: { p.reminder_prefs.isOn(k) }, set: { v in app.updateProfile { $0.reminder_prefs.enabled[k] = v } }))
                        }
                        Stepper("מים כל \(p.reminder_prefs.water_interval_min) דקות", value: Binding(get: { p.reminder_prefs.water_interval_min },
                                set: { v in app.updateProfile { $0.reminder_prefs.water_interval_min = v } }), in: 30...240, step: 15)
                        HStack {
                            Text("שעות שקט")
                            Spacer()
                            timePicker(p.reminder_prefs.quiet_start) { v in app.updateProfile { $0.reminder_prefs.quiet_start = v } }
                            Text("–")
                            timePicker(p.reminder_prefs.quiet_end) { v in app.updateProfile { $0.reminder_prefs.quiet_end = v } }
                        }
                        NavigationLink { MealRemindersView() } label: {
                            Label("תזכורות ארוחות ושעות", systemImage: "fork.knife.circle")
                        }
                        NavigationLink { SupplementsView() } label: {
                            Label("תוספי תזונה ותזכורות", systemImage: "pills")
                        }
                        NavigationLink { SmokingView() } label: {
                            Label("מעקב עישון ותוכנית הפסקה", systemImage: "smoke")
                        }
                        Picker("שקילה ביום", selection: Binding(get: { p.reminder_prefs.weigh_in_weekday }, set: { v in app.updateProfile { $0.reminder_prefs.weigh_in_weekday = v } })) {
                            ForEach(0..<7, id: \.self) { Text(Clock.weekdaysHe[$0]).tag($0) }
                        }
                    }
                }
                Section("Apple Health") {
                    if Health.shared.isAvailable {
                        Toggle("סנכרון עם Apple Health", isOn: Binding(get: { healthOn }, set: { v in
                            if v { Task { healthOn = await Health.shared.requestAccess(); Health.shared.startBackgroundUpdates(); await Health.shared.sync(into: app) } }
                            else { UserDefaults.standard.set(false, forKey: "fitflow.health"); healthOn = false }
                        }))
                        Text("קורא צעדים, שינה, משקל וקלוריות בפעילות. כותב שקילות ואימונים.").font(.system(size: 12)).foregroundStyle(Theme.fg3)
                    } else {
                        Text("Apple Health לא זמין במכשיר הזה.").foregroundStyle(Theme.fg2)
                    }
                }
                Section("סנכרון עם האתר") {
                    HStack { Text("מצב"); Spacer(); Text(app.isCloud ? "מחובר לענן" : "על המכשיר בלבד").foregroundStyle(app.isCloud ? Theme.lime : Theme.fg2) }
                    if let email = app.supabase?.session?.email { HStack { Text("חשבון"); Spacer(); Text(email).foregroundStyle(Theme.fg2) } }
                    Button("הגדרות סנכרון") { showCloud = true }
                    if app.isCloud {
                        Button("העלאת נתונים מהמכשיר לחשבון") { Task { await app.uploadLocalData() } }
                        Button("סנכרון עכשיו") { Task { await app.reload() } }
                        Button("התנתקות", role: .destructive) { app.signOut() }
                    }
                }
                if !app.isCloud {
                    Section {
                        Button("מחיקת כל הנתונים מהמכשיר", role: .destructive) { confirmWipe = true }
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(ScreenBackground())
            .navigationTitle("פרופיל")
            .sheet(isPresented: $showCloud) { CloudSettingsView() }
            .sheet(isPresented: $showTargets) { TargetsSheet() }
            .confirmationDialog("למחוק את כל הנתונים מהמכשיר? אי אפשר לבטל.", isPresented: $confirmWipe, titleVisibility: .visible) {
                Button("מחיקה", role: .destructive) { app.wipeLocal() }
            }
        }
    }

    private func bind(_ kp: WritableKeyPath<Profile, String>, _ p: Profile) -> Binding<String> {
        Binding(get: { p[keyPath: kp] }, set: { v in app.updateProfile { $0[keyPath: kp] = v } })
    }

    private func num(_ label: String, _ b: Binding<String>) -> some View {
        HStack { Text(label); Spacer(); TextField("—", text: b).keyboardType(.decimalPad).multilineTextAlignment(.trailing).frame(width: 90) }
    }

    private func picker(_ label: String, _ options: [String: String], _ value: String?, _ set: @escaping (String?) -> Void) -> some View {
        Picker(label, selection: Binding(get: { value }, set: set)) {
            Text("לא נבחר").tag(String?.none)
            ForEach(options.keys.sorted(), id: \.self) { k in Text(options[k] ?? k).tag(String?.some(k)) }
        }
    }

    private func timePicker(_ value: HHMM, _ set: @escaping (HHMM) -> Void) -> some View {
        DatePicker("", selection: Binding(get: { Clock.at(Clock.today(), value) }, set: { set(Clock.hhmm(from: $0)) }), displayedComponents: .hourAndMinute)
            .labelsHidden()
    }
}

/// Targets are only changed here, by the user. The calculator shows a suggestion and its formula;
/// nothing is applied until "use these values" is pressed.
struct TargetsSheet: View {
    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var kcal: Int?
    @State private var protein: Int?
    @State private var carbs: Int?
    @State private var fat: Int?
    @State private var male = true

    var body: some View {
        NavigationStack {
            Form {
                Section("היעדים שלך") {
                    row("קלוריות", $kcal)
                    row("חלבון (ג׳)", $protein)
                    row("פחמימות (ג׳)", $carbs)
                    row("שומן (ג׳)", $fat)
                }
                Section {
                    Picker("מין (לחישוב בלבד)", selection: $male) { Text("זכר").tag(true); Text("נקבה").tag(false) }.pickerStyle(.segmented)
                    if let p = app.profile, let s = Targets.suggest(p, male: male) {
                        Text("BMR \(s.bmr) · TDEE \(s.tdee)").foregroundStyle(Theme.fg2)
                        Text("הצעה: \(s.calories) קלוריות · ח \(s.protein) · פ \(s.carbs) · ש \(s.fat)").font(.system(size: 15, weight: .semibold))
                        Button("להשתמש בערכים האלה") { kcal = s.calories; protein = s.protein; carbs = s.carbs; fat = s.fat }
                    } else {
                        Text("כדי לחשב צריך גיל, גובה, משקל, רמת פעילות ומטרה בפרופיל.").foregroundStyle(Theme.fg2)
                    }
                } header: { Text("מחשבון (הצעה בלבד)") } footer: {
                    Text("BMR לפי Mifflin-St Jeor, כפול מקדם פעילות, עם התאמה למטרה. חלבון 1.8–2.0 ג׳ לק״ג, שומן 27% מהקלוריות, והשאר פחמימות. זו הערכה כללית ולא ייעוץ תזונתי.")
                }
            }
            .scrollContentBackground(.hidden)
            .background(ScreenBackground())
            .navigationTitle("יעדים")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("ביטול") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("שמירה") {
                        app.updateProfile { $0.calorie_target = kcal; $0.protein_target_g = protein; $0.carbs_target_g = carbs; $0.fat_target_g = fat }
                        dismiss()
                    }
                }
            }
            .onAppear {
                let p = app.profile
                kcal = p?.calorie_target; protein = p?.protein_target_g; carbs = p?.carbs_target_g; fat = p?.fat_target_g
            }
        }
    }

    private func row(_ label: String, _ v: Binding<Int?>) -> some View {
        HStack { Text(label); Spacer(); TextField("—", text: intBinding({ v.wrappedValue }, { v.wrappedValue = $0 })).keyboardType(.numberPad).multilineTextAlignment(.trailing).frame(width: 90) }
    }
}

/// FITFLOW Pro status: upgrade for free users, renewal and management for members.
private struct ProSection: View {
    @Binding var showPaywall: Bool
    @Binding var showManage: Bool
    private var subs: Subscriptions { .shared }

    var body: some View {
        Section {
            if subs.isPro {
                HStack(spacing: 12) {
                    ProBadge(size: 40)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("FITFLOW Pro פעיל").font(.system(size: 16, weight: .semibold))
                        if let d = subs.renewalDate {
                            Text((subs.willRenew ? "מתחדש ב-" : "מסתיים ב-") + d.formatted(date: .long, time: .omitted))
                                .font(.system(size: 13)).foregroundStyle(Theme.fg2)
                        }
                    }
                }
                Button("ניהול המנוי") { showManage = true }
            } else {
                Button { showPaywall = true } label: {
                    HStack(spacing: 12) {
                        ProBadge(size: 40)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("FITFLOW Pro").font(.system(size: 16, weight: .semibold)).foregroundStyle(Theme.fg)
                            Text(subs.trialEligible ? "מאמן אישי, צילום ארוחה, סריקת ברקוד ועוד. 7 ימים חינם." : "מאמן אישי, צילום ארוחה, סריקת ברקוד ועוד.")
                                .font(.system(size: 13)).foregroundStyle(Theme.fg2)
                        }
                        Spacer()
                        Image(systemName: "chevron.left").foregroundStyle(Theme.fg3)
                    }
                }
                Button("שחזור רכישות") { Task { await subs.restore() } }
            }
        }
        .sheet(isPresented: $showPaywall) { PaywallView() }
        .manageSubscriptionsSheet(isPresented: $showManage)
    }
}
