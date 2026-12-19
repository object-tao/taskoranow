import SwiftUI
import WidgetKit

struct CountEntry: TimelineEntry {
    let date: Date
    let count: Int?
}

struct CountProvider: TimelineProvider {
    func placeholder(in context:Context) -> CountEntry { CountEntry(date:Date(),count:3) }
    func getSnapshot(in context:Context,completion:@escaping (CountEntry)->Void) {
        completion(context.isPreview ? placeholder(in:context) : CountEntry(date:Date(),count:CountStore.read()[Dates.key()]))
    }
    func getTimeline(in context:Context,completion:@escaping (Timeline<CountEntry>)->Void) {
        let now=Date(), calendar=Calendar.current, values=CountStore.read()
        let tomorrow=calendar.startOfDay(for:Dates.shift(now,1))
        let entries=[now,tomorrow].map { CountEntry(date:$0,count:values[Dates.key($0)]) }
        completion(Timeline(entries:entries,policy:.after(now.addingTimeInterval(1800))))
    }
}

struct CountFace: View {
    @Environment(\.widgetFamily) var family
    let entry: CountEntry
    var body: some View {
        let count=entry.count.map(String.init) ?? "–"
        Group {
            switch family {
            case .accessoryInline:
                Text("今日 \(count) 项")
            case .accessoryCircular:
                VStack(spacing:0) {
                    Text(count).font(.headline).monospacedDigit().minimumScaleFactor(0.5)
                    Text("今日").font(.caption2)
                }
            default:
                Label("今日剩余 \(count) 项",systemImage:"checklist")
            }
        }.containerBackground(for:.widget) { Color.clear }
         .accessibilityLabel(entry.count == nil ? "打开序事同步" : "今日剩余 \(count) 项")
    }
}

@main struct TodayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind:"TaskoraToday",provider:CountProvider()) { CountFace(entry:$0) }
            .configurationDisplayName("今日剩余")
            .description("显示上次同步后，今天还要完成的事项数。")
            .supportedFamilies([.accessoryCircular,.accessoryInline,.accessoryRectangular])
    }
}
