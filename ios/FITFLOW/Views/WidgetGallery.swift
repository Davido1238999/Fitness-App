#if DEBUG
import SwiftUI

/// Debug builds only (-widgetPreview): the widgets at their real sizes, for screenshots.
struct WidgetGallery: View {
    private let s = ProcessInfo.processInfo.arguments.contains("-widgetSample") ? .sample : (WidgetSummary.load() ?? .sample)
    private let h = ProcessInfo.processInfo.arguments.contains("-widgetSample") ? .sample : (WidgetHealth.load() ?? .sample)
    private var rest: WidgetSummary { var r = s; r.restUntil = Date().addingTimeInterval(75); return r }
    private var next: WidgetSummary.MealSlot? { TodayEntry(date: Date(), summary: s).nextMeal }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                if ProcessInfo.processInfo.arguments.contains("-widgetSmoke") {
                    Text("עישון").font(.system(size: 28, weight: .bold))
                    HStack(spacing: 20) {
                        tile(SmokeSmallView(s: .sample), w: 170, h: 170)
                        SmokeCircularView(s: .sample).frame(width: 72, height: 72)
                            .padding(8).background(.white.opacity(0.12), in: RoundedRectangle(cornerRadius: 18))
                    }
                    tile(SmokeMediumView(s: .sample), w: 364, h: 170)
                }
                if !ProcessInfo.processInfo.arguments.contains("-widgetHealth") {
                Text("ווידג'טים").font(.system(size: 28, weight: .bold))
                HStack(spacing: 20) {
                    tile(SmallView(s: s), w: 170, h: 170)
                    Spacer()
                }
                tile(MediumView(s: s, next: next), w: 364, h: 170)
                Text("מסך נעילה").font(.system(size: 18, weight: .semibold)).padding(.top, 8)
                HStack(spacing: 14) {
                    CircularView(s: s).frame(width: 72, height: 72)
                        .padding(8).background(.white.opacity(0.12), in: RoundedRectangle(cornerRadius: 18))
                    RectangularView(s: s, next: next).frame(width: 172, height: 72)
                        .padding(8).background(.white.opacity(0.12), in: RoundedRectangle(cornerRadius: 18))
                }
                InlineView(s: s).padding(10).background(.white.opacity(0.12), in: Capsule())
                }
                Text("אימון, תפריט, מאמן וסריקה").font(.system(size: 18, weight: .semibold)).padding(.top, 8)
                tile(WorkoutMediumView(s: rest), w: 364, h: 170)
                HStack(spacing: 20) {
                    tile(WorkoutSmallView(s: s), w: 170, h: 170)
                    tile(MealSmallView(s: s), w: 170, h: 170)
                }
                tile(MealMediumView(s: s), w: 364, h: 170)
                tile(CoachMediumView(s: s), w: 364, h: 170)
                HStack(spacing: 20) {
                    tile(CoachSmallView(s: s), w: 170, h: 170)
                    tile(ScanSmallView(), w: 170, h: 170)
                }
                HStack(spacing: 14) {
                    ScanCircularView().frame(width: 72, height: 72)
                        .padding(8).background(.white.opacity(0.12), in: RoundedRectangle(cornerRadius: 18))
                    WorkoutRectangularView(s: rest).frame(width: 172, height: 72)
                        .padding(8).background(.white.opacity(0.12), in: RoundedRectangle(cornerRadius: 18))
                }
                Text("מים").font(.system(size: 18, weight: .semibold)).padding(.top, 8)
                HStack(spacing: 20) {
                    tile(WaterSmallView(s: s), w: 170, h: 170)
                    WaterCircularView(s: s).frame(width: 72, height: 72)
                        .padding(8).background(.white.opacity(0.12), in: RoundedRectangle(cornerRadius: 18))
                }
                tile(WaterMediumView(s: s), w: 364, h: 170)
                Text("צעדים ודופק").font(.system(size: 18, weight: .semibold)).padding(.top, 8)
                HStack(spacing: 20) {
                    tile(StepsSmallView(h: h), w: 170, h: 170)
                    tile(HeartSmallView(h: h), w: 170, h: 170)
                }
                tile(StepsWeekView(h: h), w: 364, h: 170)
                tile(HeartMediumView(h: h), w: 364, h: 170)
                HStack(spacing: 14) {
                    StepsCircularView(h: h).frame(width: 72, height: 72)
                        .padding(8).background(.white.opacity(0.12), in: RoundedRectangle(cornerRadius: 18))
                    StepsRectangularView(h: h).frame(width: 172, height: 72)
                        .padding(8).background(.white.opacity(0.12), in: RoundedRectangle(cornerRadius: 18))
                }
                HeartRectangularView(h: h).frame(width: 172, height: 72)
                    .padding(8).background(.white.opacity(0.12), in: RoundedRectangle(cornerRadius: 18))
            }
            .padding(20)
        }
        .background(LinearGradient(colors: [Color(hex: 0x1d2b4a), Color(hex: 0x3a1f4d)], startPoint: .top, endPoint: .bottom).ignoresSafeArea())
    }

    private func tile(_ v: some View, w: CGFloat, h: CGFloat) -> some View {
        v.padding(16).frame(width: w, height: h)
            .background(W.bg, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
    }
}
#endif
