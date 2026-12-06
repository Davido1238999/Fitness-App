import SwiftUI

/// FITFLOW Pro: chat with the coach, weekly check-ins, and proposed changes to approve.
struct CoachView: View {
    @Environment(AppStore.self) private var app
    private var coach: CoachStore { .shared }
    private var subs: Subscriptions { .shared }

    @State private var draft = ""
    @State private var showPaywall = false
    @State private var confirmClear = false
    @FocusState private var focused: Bool

    private let suggestions = [
        "איך הייתה ההתקדמות שלי החודש?",
        "האם אני אוכל מספיק חלבון?",
        "למה המשקל שלי תקוע?",
        "מה להעלות באימון הבא?",
    ]

    var body: some View {
        NavigationStack {
            Group {
                if subs.isPro || Self.previewChat { chat } else { intro }
            }
            .background(ScreenBackground())
            .navigationTitle("המאמן")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if subs.isPro && !coach.messages.isEmpty {
                    ToolbarItem(placement: .primaryAction) {
                        Menu {
                            Button("שיחה חדשה", systemImage: "square.and.pencil") { confirmClear = true }
                        } label: { Image(systemName: "ellipsis.circle") }
                    }
                }
            }
            .confirmationDialog("למחוק את השיחה ולהתחיל מחדש?", isPresented: $confirmClear, titleVisibility: .visible) {
                Button("שיחה חדשה", role: .destructive) { coach.clear() }
            }
            .sheet(isPresented: $showPaywall) { PaywallView(highlight: .coach) }
        }
    }

    #if DEBUG
    static let previewChat = ProcessInfo.processInfo.arguments.contains("-coachPreview")
    #else
    static let previewChat = false
    #endif

    // MARK: Chat

    private var chat: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 18) {
                    if coach.messages.isEmpty { welcome }
                    ForEach(coach.messages) { m in
                        MessageView(message: m, isLast: m.id == coach.messages.last?.id) { q in
                            Task { await coach.send(q, app: app) }
                        }
                        .id(m.id)
                        .transition(.asymmetric(insertion: .move(edge: .bottom).combined(with: .opacity), removal: .opacity))
                    }
                    if coach.thinking { ThinkingRow().id("thinking").transition(.opacity) }
                    if let error = coach.error { errorRow(error) }
                    Color.clear.frame(height: 4).id("bottom")
                }
                .padding(16)
                .animation(.spring(duration: 0.45, bounce: 0.15), value: coach.messages.count)
                .animation(.easeOut(duration: 0.2), value: coach.thinking)
            }
            .scrollDismissesKeyboard(.interactively)
            .onChange(of: coach.messages.count) { scrollDown(proxy) }
            .onChange(of: coach.thinking) { scrollDown(proxy) }
            .onAppear { proxy.scrollTo("bottom", anchor: .bottom) }
            .safeAreaInset(edge: .bottom) { inputBar }
        }
    }

    private func scrollDown(_ proxy: ScrollViewProxy) {
        withAnimation(.easeOut(duration: 0.3)) { proxy.scrollTo("bottom", anchor: .bottom) }
    }

    private var welcome: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack(spacing: 14) {
                CoachOrb(size: 52)
                VStack(alignment: .leading, spacing: 3) {
                    Text("היי \(app.profile?.display_name ?? ""), אני המאמן שלך").font(.system(size: 20, weight: .bold))
                    Text("אני רואה את הארוחות, האימונים והמשקל שלך, ועונה מתוך הנתונים.").font(.system(size: 14)).foregroundStyle(Theme.fg2)
                }
            }
            CheckinCard(due: true) { Task { await coach.checkin(app: app) } }
            VStack(alignment: .leading, spacing: 8) {
                Text("או שאלו:").font(.system(size: 13, weight: .medium)).foregroundStyle(Theme.fg3)
                FlowChips(items: suggestions) { q in Task { await coach.send(q, app: app) } }
            }
        }
        .padding(.top, 8)
    }

    private func errorRow(_ error: String) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Label(error, systemImage: "exclamationmark.triangle").font(.system(size: 14)).foregroundStyle(Theme.carbs)
            HStack {
                if coach.needsPro {
                    Button("ל-FITFLOW Pro") { showPaywall = true }.buttonStyle(.secondary)
                } else {
                    Button("לנסות שוב") { Task { await coach.retry(app: app) } }.buttonStyle(.secondary)
                }
            }
        }
    }

    private var inputBar: some View {
        VStack(spacing: 8) {
            if !coach.messages.isEmpty && coach.checkinDue && !coach.thinking {
                Button { Task { await coach.checkin(app: app) } } label: {
                    Label("בדיקה שבועית", systemImage: "calendar.badge.checkmark").font(.system(size: 13, weight: .semibold))
                        .padding(.horizontal, 12).padding(.vertical, 7)
                        .background(Theme.lime.opacity(0.14), in: Capsule()).foregroundStyle(Theme.lime)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            HStack(alignment: .bottom, spacing: 10) {
                TextField("שאלו את המאמן…", text: $draft, axis: .vertical)
                    .lineLimit(1...5)
                    .focused($focused)
                    .padding(.horizontal, 14).padding(.vertical, 11)
                    .background(Theme.s2, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(focused ? Theme.lime.opacity(0.5) : Theme.line))
                Button(action: send) {
                    Image(systemName: "arrow.up").font(.system(size: 17, weight: .bold)).foregroundStyle(Theme.limeInk)
                        .frame(width: 42, height: 42).background(canSend ? Theme.lime : Theme.s3, in: Circle())
                }
                .disabled(!canSend)
                .accessibilityLabel("שליחה")
                .sensoryFeedback(.impact(weight: .light), trigger: coach.messages.count)
            }
        }
        .padding(.horizontal, 16).padding(.top, 8).padding(.bottom, 10)
        .background(.bar)
    }

    private var canSend: Bool { !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !coach.thinking }

    private func send() {
        let t = draft
        draft = ""
        Task { await coach.send(t, app: app) }
    }

    // MARK: Not Pro

    private var intro: some View {
        ScrollView {
            VStack(spacing: 22) {
                CoachOrb(size: 120).padding(.top, 30)
                VStack(spacing: 8) {
                    Text("מאמן אישי שמכיר אותך").font(.system(size: 28, weight: .heavy, design: .rounded)).multilineTextAlignment(.center)
                    Text("שואלים בעברית ומקבלים תשובה מתוך הארוחות, האימונים והמשקל שלך. בכל שבוע: סיכום והתאמות לתוכנית, שנכנסות רק באישור שלך.")
                        .font(.system(size: 16)).foregroundStyle(Theme.fg2).multilineTextAlignment(.center)
                }
                VStack(alignment: .leading, spacing: 12) {
                    introRow("bubble.left.and.text.bubble.right", "שיחה חופשית", "\"למה המשקל תקוע?\", \"מה לאכול אחרי אימון?\"")
                    introRow("calendar.badge.checkmark", "בדיקה שבועית", "מה עבד, מה לא, ומה לשנות")
                    introRow("slider.horizontal.3", "התאמות בלחיצה", "יעדים, משקלים וחזרות, עם אפשרות לבטל")
                }
                .padding(18)
                .background(Theme.s1, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                Button(subs.trialEligible ? "לנסות 7 ימים חינם" : "להצטרף ל-Pro") { showPaywall = true }.buttonStyle(.primary)
            }
            .padding(20)
        }
    }

    private func introRow(_ icon: String, _ title: String, _ text: String) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: icon).font(.system(size: 17, weight: .semibold)).foregroundStyle(Theme.lime).frame(width: 28)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.system(size: 16, weight: .semibold))
                Text(text).font(.system(size: 14)).foregroundStyle(Theme.fg2)
            }
        }
    }
}

// MARK: - Messages

private struct MessageView: View {
    @Environment(AppStore.self) private var app
    var message: CoachMessage
    var isLast: Bool
    var onAsk: (String) -> Void

    var body: some View {
        if message.role == .user {
            HStack {
                Spacer(minLength: 50)
                HStack(spacing: 6) {
                    if message.isCheckin { Image(systemName: "calendar.badge.checkmark") }
                    Text(message.text)
                }
                .font(.system(size: 16)).foregroundStyle(Theme.limeInk)
                .padding(.horizontal, 14).padding(.vertical, 10)
                .background(Theme.lime, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            }
        } else {
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 8) {
                    CoachOrb(size: 22, still: true)
                    Text(message.isCheckin ? "בדיקה שבועית" : "המאמן").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.fg2)
                    Spacer()
                    Text(message.date.formatted(date: .omitted, time: .shortened)).font(.system(size: 12)).foregroundStyle(Theme.fg3)
                }
                if !message.highlights.isEmpty {
                    LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                        ForEach(message.highlights, id: \.self) { HighlightCard(h: $0) }
                    }
                }
                Text(Self.markdown(message.text)).font(.system(size: 16)).lineSpacing(4).textSelection(.enabled)
                ForEach(message.actions) { a in ActionCard(action: a, message: message) }
                if isLast && !message.followUps.isEmpty {
                    FlowChips(items: message.followUps, onTap: onAsk).padding(.top, 2)
                }
            }
        }
    }

    static func markdown(_ s: String) -> AttributedString {
        (try? AttributedString(markdown: s, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(s)
    }
}

private struct HighlightCard: View {
    var h: CoachHighlight
    private var color: Color { h.good == true ? Theme.lime : h.good == false ? Theme.fat : Theme.fg2 }
    private var icon: String? {
        switch h.trend { case "up": return "arrow.up.right"; case "down": return "arrow.down.right"; case "flat": return "arrow.right"; default: return nil }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(h.label).font(.system(size: 12)).foregroundStyle(Theme.fg2).lineLimit(1)
            HStack(spacing: 6) {
                Text(h.value).font(.system(size: 19, weight: .bold).monospacedDigit()).lineLimit(1).minimumScaleFactor(0.7)
                if let icon { Image(systemName: icon).font(.system(size: 12, weight: .bold)).foregroundStyle(color) }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(Theme.s1, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(color.opacity(0.25)))
    }
}

/// One proposed change: what changes from what to what, why, and approve / not now.
private struct ActionCard: View {
    @Environment(AppStore.self) private var app
    var action: CoachAction
    var message: CoachMessage

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                Image(systemName: icon).font(.system(size: 15, weight: .semibold)).foregroundStyle(Theme.limeInk)
                    .frame(width: 32, height: 32).background(Theme.lime, in: RoundedRectangle(cornerRadius: 9, style: .continuous))
                Text(title).font(.system(size: 15, weight: .semibold))
                Spacer()
            }
            ForEach(changes, id: \.0) { c in
                HStack(spacing: 6) {
                    Text(c.0).foregroundStyle(Theme.fg2)
                    Spacer()
                    if let from = c.1 { Text(from).foregroundStyle(Theme.fg3).strikethrough(); Image(systemName: "arrow.left").font(.system(size: 11)).foregroundStyle(Theme.fg3) }
                    Text(c.2).fontWeight(.semibold).foregroundStyle(Theme.lime)
                }
                .font(.system(size: 14).monospacedDigit())
            }
            if !action.reason.isEmpty { Text(action.reason).font(.system(size: 13)).foregroundStyle(Theme.fg2) }
            switch action.status {
            case .pending:
                HStack(spacing: 10) {
                    Button("אישור") { CoachStore.shared.apply(action, in: message, app: app) }
                        .font(.system(size: 15, weight: .bold)).foregroundStyle(Theme.limeInk)
                        .frame(maxWidth: .infinity).frame(height: 40).background(Theme.lime, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    Button("לא עכשיו") { CoachStore.shared.setStatus(.dismissed, action: action, in: message) }
                        .font(.system(size: 15, weight: .medium)).foregroundStyle(Theme.fg2)
                        .frame(maxWidth: .infinity).frame(height: 40).background(Theme.s3, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
                .buttonStyle(.plain)
            case .applied:
                Label("עודכן", systemImage: "checkmark.circle.fill").font(.system(size: 14, weight: .semibold)).foregroundStyle(Theme.lime)
            case .dismissed:
                Text("לא הוחל").font(.system(size: 13)).foregroundStyle(Theme.fg3)
            }
        }
        .padding(14)
        .background(Theme.s1, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(action.status == .pending ? Theme.lime.opacity(0.35) : Theme.line))
        .sensoryFeedback(.success, trigger: action.status == .applied)
    }

    private var row: WorkoutDayExercise? { action.plan_exercise_id.flatMap { id in app.data.workout_day_exercises.first { $0.id == id } } }
    private func name(_ id: ID?) -> String { id.flatMap { app.data.exercise($0)?.name_he } ?? "תרגיל" }

    private var icon: String {
        switch action.type {
        case "set_targets": return "target"
        case "swap_exercise": return "arrow.triangle.2.circlepath"
        case "add_exercise": return "plus"
        default: return "dumbbell"
        }
    }

    private var title: String {
        switch action.type {
        case "set_targets": return "עדכון יעדים יומיים"
        case "swap_exercise": return "החלפת \(name(row?.exercise_id))"
        case "add_exercise":
            let day = action.workout_day_id.flatMap { id in app.data.workout_days.first { $0.id == id }?.name } ?? "האימון"
            return "הוספת \(name(action.exercise_id)) ל\(day)"
        default: return name(row?.exercise_id)
        }
    }

    /// (label, current value or nil, proposed value)
    private var changes: [(String, String?, String)] {
        var out: [(String, String?, String)] = []
        func fmt(_ v: Int?) -> String? { v.map { $0.formatted() } }
        switch action.type {
        case "set_targets":
            let p = app.profile
            if let v = action.calorie_target { out.append(("קלוריות", fmt(p?.calorie_target), v.formatted())) }
            if let v = action.protein_target_g { out.append(("חלבון (ג׳)", fmt(p?.protein_target_g), "\(v)")) }
            if let v = action.carbs_target_g { out.append(("פחמימות (ג׳)", fmt(p?.carbs_target_g), "\(v)")) }
            if let v = action.fat_target_g { out.append(("שומן (ג׳)", fmt(p?.fat_target_g), "\(v)")) }
            if let v = action.water_goal_ml { out.append(("מים (מ״ל)", fmt(p?.water_goal_ml), v.formatted())) }
        case "swap_exercise":
            out.append(("תרגיל", name(row?.exercise_id), name(action.exercise_id)))
            fallthrough
        default:
            if let v = action.sets { out.append(("סטים", row.map { "\($0.sets)" }, "\(v)")) }
            if let v = action.reps, !v.isEmpty { out.append(("חזרות", row?.reps, v)) }
            if let v = action.weight_kg { out.append(("משקל (ק״ג)", row?.weight_kg?.clean, v.clean)) }
            if let v = action.rest_sec { out.append(("מנוחה (שנ׳)", row.map { "\($0.rest_sec)" }, "\(v)")) }
        }
        return out
    }
}

// MARK: - Pieces

private struct CheckinCard: View {
    var due: Bool
    var onTap: () -> Void
    var body: some View {
        Button(action: onTap) {
            HStack(spacing: 14) {
                Image(systemName: "calendar.badge.checkmark").font(.system(size: 24, weight: .semibold)).foregroundStyle(Theme.limeInk)
                    .frame(width: 52, height: 52).background(Theme.lime, in: RoundedRectangle(cornerRadius: 15, style: .continuous))
                VStack(alignment: .leading, spacing: 3) {
                    Text("בדיקה שבועית").font(.system(size: 17, weight: .bold)).foregroundStyle(Theme.fg)
                    Text("סיכום של השבוע מול המטרה, והתאמות לתוכנית").font(.system(size: 14)).foregroundStyle(Theme.fg2)
                }
                Spacer()
                Image(systemName: "chevron.left").foregroundStyle(Theme.fg3)
            }
            .padding(16)
            .background(LinearGradient(colors: [Theme.lime.opacity(0.16), Theme.s1], startPoint: .topLeading, endPoint: .bottomTrailing),
                        in: RoundedRectangle(cornerRadius: 22, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(Theme.lime.opacity(0.3)))
        }
        .buttonStyle(.plain)
    }
}

/// Wrapping row of tappable question chips.
private struct FlowChips: View {
    var items: [String]
    var onTap: (String) -> Void
    var body: some View {
        FlowLayout(spacing: 8) {
            ForEach(items, id: \.self) { q in
                Button { onTap(q) } label: {
                    Text(q).font(.system(size: 14)).foregroundStyle(Theme.fg)
                        .padding(.horizontal, 12).padding(.vertical, 8)
                        .background(Theme.s2, in: Capsule()).overlay(Capsule().stroke(Theme.line))
                }
                .buttonStyle(.plain)
            }
        }
    }
}

private struct FlowLayout: Layout {
    var spacing: CGFloat = 8
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, rowH: CGFloat = 0, maxX: CGFloat = 0
        for s in subviews {
            let size = s.sizeThatFits(.unspecified)
            if x > 0 && x + size.width > width { x = 0; y += rowH + spacing; rowH = 0 }
            x += size.width + spacing; rowH = max(rowH, size.height); maxX = max(maxX, x - spacing)
        }
        return CGSize(width: min(maxX, width), height: y + rowH)
    }
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX, y = bounds.minY, rowH: CGFloat = 0
        for s in subviews {
            let size = s.sizeThatFits(.unspecified)
            if x > bounds.minX && x + size.width > bounds.maxX { x = bounds.minX; y += rowH + spacing; rowH = 0 }
            s.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
            x += size.width + spacing; rowH = max(rowH, size.height)
        }
    }
}

private struct ThinkingRow: View {
    @State private var phase = 0
    var body: some View {
        HStack(spacing: 10) {
            CoachOrb(size: 30, active: true)
            HStack(spacing: 5) {
                ForEach(0..<3) { i in
                    Circle().fill(Theme.fg2).frame(width: 7, height: 7).opacity(phase == i ? 1 : 0.3)
                }
            }
            Text("המאמן חושב…").font(.system(size: 14)).foregroundStyle(Theme.fg2)
        }
        .task {
            while !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(350))
                withAnimation(.easeInOut(duration: 0.25)) { phase = (phase + 1) % 3 }
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// The coach's mark: a glowing, slowly turning orb that speeds up while it thinks.
/// Idle, it turns with a Core Animation rotation (no per-frame SwiftUI work); only while
/// thinking does it redraw every frame, capped at 30 per second.
struct CoachOrb: View {
    var size: CGFloat
    var active = false
    var still = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var turn = false

    var body: some View {
        Group {
            if active && !still && !reduceMotion {
                TimelineView(.animation(minimumInterval: 1.0 / 30)) { tl in
                    let t = tl.date.timeIntervalSinceReferenceDate * 2.2
                    orb(angle: t, highlight: t)
                        .scaleEffect(1 + 0.06 * sin(t * 2))
                }
            } else {
                orb(angle: 0, highlight: 0.8)
                    .rotationEffect(.degrees(turn ? 360 : 0))
                    .onAppear {
                        guard !still, !reduceMotion else { return }
                        withAnimation(.linear(duration: 10).repeatForever(autoreverses: false)) { turn = true }
                    }
            }
        }
        .shadow(color: Theme.lime.opacity(active ? 0.6 : 0.3), radius: size * 0.25)
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }

    private func orb(angle: Double, highlight t: Double) -> some View {
        ZStack {
            Circle()
                .fill(AngularGradient(colors: [Theme.lime, Color(hex: 0xff8a3d), Color(hex: 0xff4d6d), Color(hex: 0x8c0f1a), Theme.lime], center: .center,
                                      angle: .radians(angle)))
                .blur(radius: size * 0.12)
            Circle()
                .fill(RadialGradient(colors: [.white.opacity(0.85), .white.opacity(0)], center: UnitPoint(x: 0.35 + 0.1 * sin(t), y: 0.3 + 0.1 * cos(t)),
                                     startRadius: 0, endRadius: size * 0.45))
                .blendMode(.overlay)
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .drawingGroup()
    }
}
