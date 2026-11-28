// Renders the Home Screen widget to PNGs inside the iOS Simulator, to check how it looks:
//   node scripts/widget-snapshots.mjs   (compiles this with the widget source and runs it via simctl spawn)
import SwiftUI
import UIKit
import WidgetKit

@MainActor
func render(_ family: WidgetFamily, _ size: CGSize, _ entry: MysteryEntry, _ out: String) {
    let view = ZStack { Backdrop(entry: entry); MysteryView(entry: entry, forcedFamily: family) }
        .frame(width: size.width, height: size.height)
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
    let r = ImageRenderer(content: view)
    r.scale = 3
    if let data = r.uiImage?.pngData() { try? data.write(to: URL(fileURLWithPath: out)); print("wrote", out) }
}

@main
struct Snapshots {
    static func main() async {
        let outDir = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "/tmp"
        let now = Date.now
        let p = Daily.pick(now)
        print("pick:", p?.id ?? "none", "#\(Daily.number(now))")
        let img = await p.asyncMap(Imagery.image(for:)) ?? nil
        print("image:", img != nil)
        let e = MysteryEntry(date: now, place: p, number: Daily.number(now), image: img)
        await MainActor.run {
            render(.systemSmall, CGSize(width: 170, height: 170), e, "\(outDir)/widget-small.png")
            render(.systemMedium, CGSize(width: 364, height: 170), e, "\(outDir)/widget-medium.png")
            render(.systemLarge, CGSize(width: 364, height: 382), e, "\(outDir)/widget-large.png")
        }
        // Tomorrow's, for a second example.
        let next = now.addingTimeInterval(86_400)
        let q = Daily.pick(next)
        let img2 = await q.asyncMap(Imagery.image(for:)) ?? nil
        let e2 = MysteryEntry(date: next, place: q, number: Daily.number(next), image: img2)
        await MainActor.run { render(.systemSmall, CGSize(width: 170, height: 170), e2, "\(outDir)/widget-small-2.png") }
    }
}
