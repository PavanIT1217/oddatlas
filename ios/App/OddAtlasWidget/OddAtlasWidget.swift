import SwiftUI
import UIKit
import WidgetKit

// Today's mystery on the Home Screen and Lock Screen. It picks the same place as the app
// (src/core/discover.ts dailyPick): FNV-1a of "oddatlas:YYYY-MM-DD" (UTC) over the places with a
// teaser, in the order written to WidgetData.json at build time (vite.config.ts › widgetData), and shows
// the place from orbit using the same licensed Esri imagery as the app.

struct WidgetPlace: Decodable {
    let id: String
    let name: String
    let hook: String
    let country: String
    let lat: Double
    let lng: Double
    let zoom: Int
}

struct WidgetData: Decodable {
    let tileUrl: String
    let pool: [WidgetPlace]

    static let shared: WidgetData? = {
        guard let url = Bundle.main.url(forResource: "WidgetData", withExtension: "json"),
              let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(WidgetData.self, from: data)
    }()
}

enum Daily {
    static var utc: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "UTC")!
        return c
    }()

    static func key(_ date: Date) -> String {
        let d = utc.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", d.year!, d.month!, d.day!)
    }

    /// FNV-1a over UTF-16 code units, as in the app.
    static func hash(_ s: String) -> UInt32 {
        var h: UInt32 = 0x811c9dc5
        for u in s.utf16 {
            h ^= UInt32(u)
            h = h &* 0x01000193
        }
        return h
    }

    static func pick(_ date: Date) -> WidgetPlace? {
        guard let pool = WidgetData.shared?.pool, !pool.isEmpty else { return nil }
        return pool[Int(hash("oddatlas:\(key(date))") % UInt32(pool.count))]
    }

    /// Days since 2026-01-01 (UTC), plus one — the mystery number shown in the app.
    static func number(_ date: Date) -> Int {
        let start = utc.date(from: DateComponents(year: 2026, month: 1, day: 1))!
        return (utc.dateComponents([.day], from: start, to: utc.startOfDay(for: date)).day ?? 0) + 1
    }

    static func nextMidnight(after date: Date) -> Date {
        utc.date(byAdding: .day, value: 1, to: utc.startOfDay(for: date))!
    }
}

/// A satellite view of the place: the 256 px tiles covering a 768×768 px window centred on it.
enum Imagery {
    static let window = 768.0

    static func image(for p: WidgetPlace) async -> UIImage? {
        guard let template = WidgetData.shared?.tileUrl else { return nil }
        let z = max(2, min(18, p.zoom - 1))
        let n = Int(pow(2.0, Double(z)))
        let s = sin(max(-85, min(85, p.lat)) * .pi / 180)
        // Whole pixels, so tiles meet without seams.
        let px = ((p.lng + 180) / 360 * Double(n) * 256).rounded()
        let py = ((0.5 - log((1 + s) / (1 - s)) / (4 * .pi)) * Double(n) * 256).rounded()
        let left = px - window / 2, top = py - window / 2
        let x0 = Int(floor(left / 256)), x1 = Int(floor((left + window - 1) / 256))
        let y0 = Int(floor(top / 256)), y1 = Int(floor((top + window - 1) / 256))
        var tiles: [(Int, Int, UIImage)] = []
        await withTaskGroup(of: (Int, Int, UIImage?).self) { group in
            for ty in y0...y1 where ty >= 0 && ty < n {
                for tx in x0...x1 {
                    let wrapped = ((tx % n) + n) % n
                    let urlString = template.replacingOccurrences(of: "{z}", with: "\(z)")
                        .replacingOccurrences(of: "{x}", with: "\(wrapped)")
                        .replacingOccurrences(of: "{y}", with: "\(ty)")
                    group.addTask {
                        guard let url = URL(string: urlString),
                              let (data, _) = try? await URLSession.shared.data(from: url) else { return (tx, ty, nil) }
                        return (tx, ty, UIImage(data: data))
                    }
                }
            }
            for await (tx, ty, img) in group { if let img { tiles.append((tx, ty, img)) } }
        }
        guard !tiles.isEmpty else { return nil }
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        return UIGraphicsImageRenderer(size: CGSize(width: window, height: window), format: format).image { ctx in
            ctx.cgContext.interpolationQuality = .high
            for (tx, ty, img) in tiles {
                img.draw(in: CGRect(x: Double(tx * 256) - left, y: Double(ty * 256) - top, width: 256, height: 256))
            }
        }
    }
}

struct MysteryEntry: TimelineEntry {
    let date: Date
    let place: WidgetPlace?
    let number: Int
    let image: UIImage?
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> MysteryEntry {
        MysteryEntry(date: .now, place: Daily.pick(.now), number: Daily.number(.now), image: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (MysteryEntry) -> Void) {
        Task { completion(await entry(for: .now, withImage: true)) }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<MysteryEntry>) -> Void) {
        Task {
            let now = Date.now
            let today = await entry(for: now, withImage: true)
            let midnight = Daily.nextMidnight(after: now)
            // Without the image the next entry still shows the right question at midnight; the widget
            // asks for a fresh timeline (with imagery) right after.
            let tomorrow = MysteryEntry(date: midnight, place: Daily.pick(midnight), number: Daily.number(midnight), image: nil)
            completion(Timeline(entries: [today, tomorrow], policy: .after(midnight.addingTimeInterval(60))))
        }
    }

    private func entry(for date: Date, withImage: Bool) async -> MysteryEntry {
        let p = Daily.pick(date)
        let img = withImage ? await p.asyncMap(Imagery.image(for:)) ?? nil : nil
        return MysteryEntry(date: date, place: p, number: Daily.number(date), image: img)
    }
}

extension Optional {
    func asyncMap<T>(_ f: (Wrapped) async -> T) async -> T? {
        guard let v = self else { return nil }
        return await f(v)
    }
}

private let amber = Color(red: 1, green: 0.82, blue: 0.48)

struct MysteryView: View {
    @Environment(\.widgetFamily) private var envFamily
    let entry: MysteryEntry
    /// Set only by the snapshot harness (scripts/widget-snapshots.swift); WidgetKit supplies the family.
    var forcedFamily: WidgetFamily? = nil
    private var family: WidgetFamily { forcedFamily ?? envFamily }

    var body: some View {
        switch family {
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                Text("Mystery #\(entry.number)").font(.caption2.weight(.semibold)).widgetAccentable()
                Text(entry.place?.hook ?? "Open OddAtlas").font(.footnote.weight(.semibold)).lineLimit(3)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        case .accessoryInline:
            Text(entry.place?.hook ?? "Today’s mystery")
        default:
            let small = family == .systemSmall
            VStack(alignment: .leading, spacing: small ? 3 : 5) {
                Spacer(minLength: 0)
                Text("MYSTERY #\(entry.number)")
                    .font(.system(size: small ? 10 : 11, weight: .bold))
                    .tracking(0.6)
                    .foregroundStyle(amber)
                Text(entry.place?.hook ?? "Open OddAtlas for today’s mystery")
                    .font(.system(size: small ? 15 : family == .systemLarge ? 24 : 19, weight: .heavy))
                    .tracking(-0.3)
                    .foregroundStyle(.white)
                    .lineLimit(small ? 4 : 3)
                    .minimumScaleFactor(0.8)
                if !small, let country = entry.place?.country {
                    Text("Somewhere in \(country)")
                        .font(.system(size: 13, weight: .medium))
                        .foregroundStyle(.white.opacity(0.8))
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
            .padding(small ? 14 : 18)
            .shadow(color: .black.opacity(0.35), radius: 8, y: 1)
        }
    }
}

struct Backdrop: View {
    let entry: MysteryEntry
    var body: some View {
        ZStack {
            LinearGradient(colors: [Color(red: 0.05, green: 0.11, blue: 0.18), .black], startPoint: .top, endPoint: .bottom)
            if let img = entry.image {
                // Fill without growing the layout (a bare scaledToFill image would widen the widget).
                Color.clear.overlay(Image(uiImage: img).resizable().scaledToFill()).clipped()
            }
            LinearGradient(stops: [.init(color: .clear, location: 0.25), .init(color: .black.opacity(0.55), location: 0.6), .init(color: .black.opacity(0.88), location: 1)],
                           startPoint: .top, endPoint: .bottom)
        }
    }
}

#if !WIDGET_SNAPSHOT
@main
struct OddAtlasWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "OddAtlasMystery", provider: Provider()) { entry in
            MysteryView(entry: entry)
                .containerBackground(for: .widget) { Backdrop(entry: entry) }
                .widgetURL(URL(string: "oddatlas://today"))
        }
        .configurationDisplayName("Today’s Mystery")
        .description("A strange place on Earth every day, seen from orbit.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryRectangular, .accessoryInline])
        .contentMarginsDisabled()
    }
}
#endif
