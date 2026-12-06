import Foundation

/// Calendar helpers. Dates are local wall-clock dates ("today" must match the user's day),
/// stored as "yyyy-MM-dd" strings exactly like the web app and the database.
enum Clock {
    static let calendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = .current
        c.firstWeekday = 1 // Sunday, as in Israel
        return c
    }()

    private static let dayFormatter: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = .current
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    private static let isoFull: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    private static let isoPlain: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()

    static func nowISO() -> ISODateTime { isoFull.string(from: Date()) }
    static func iso(_ d: Date) -> ISODateTime { isoFull.string(from: d) }
    static func parseISO(_ s: String) -> Date? { isoFull.date(from: s) ?? isoPlain.date(from: s) }

    static func day(_ d: Date = Date()) -> ISODate { dayFormatter.string(from: d) }
    static func today() -> ISODate { day() }
    static func date(_ s: ISODate) -> Date { dayFormatter.date(from: s) ?? Date() }
    static func addDays(_ s: ISODate, _ n: Int) -> ISODate {
        day(calendar.date(byAdding: .day, value: n, to: date(s)) ?? date(s))
    }
    /// 0 = Sunday … 6 = Saturday.
    static func weekday(_ s: ISODate) -> Int { calendar.component(.weekday, from: date(s)) - 1 }
    static func weekStart(_ s: ISODate) -> ISODate { addDays(s, -weekday(s)) }
    static func daysBetween(_ a: ISODate, _ b: ISODate) -> Int {
        calendar.dateComponents([.day], from: date(a), to: date(b)).day ?? 0
    }

    static func minutes(_ t: HHMM) -> Int {
        let p = t.split(separator: ":").compactMap { Int($0) }
        guard let h = p.first else { return 0 }
        return h * 60 + (p.count > 1 ? p[1] : 0)
    }
    static func hhmm(_ minutes: Int) -> HHMM {
        let m = ((minutes % 1440) + 1440) % 1440
        return String(format: "%02d:%02d", m / 60, m % 60)
    }
    static func nowMinutes(_ d: Date = Date()) -> Int {
        let c = calendar.dateComponents([.hour, .minute], from: d)
        return (c.hour ?? 0) * 60 + (c.minute ?? 0)
    }
    static func hhmm(from d: Date) -> HHMM { hhmm(nowMinutes(d)) }
    /// A Date for the given day and time.
    static func at(_ day: ISODate, _ time: HHMM) -> Date {
        let m = minutes(time)
        return calendar.date(bySettingHour: m / 60, minute: m % 60, second: 0, of: date(day)) ?? date(day)
    }
    /// True when `t` is in [start, end), which may wrap past midnight.
    static func inWindow(_ t: Int, _ start: HHMM, _ end: HHMM) -> Bool {
        let s = minutes(start), e = minutes(end)
        return s <= e ? (t >= s && t < e) : (t >= s || t < e)
    }

    static let weekdaysHe = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"]
    static let weekdaysShort = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"]

    private static let heLong: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "he_IL")
        f.dateFormat = "EEEE, d בMMMM"
        return f
    }()
    private static let heShort: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "he_IL")
        f.dateFormat = "d.M"
        return f
    }()
    static func longHe(_ s: ISODate) -> String { heLong.string(from: date(s)) }
    static func shortHe(_ s: ISODate) -> String { heShort.string(from: date(s)) }

    static func duration(_ seconds: Int) -> String {
        let h = seconds / 3600, m = (seconds % 3600) / 60, s = seconds % 60
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, s) : String(format: "%d:%02d", m, s)
    }
}
