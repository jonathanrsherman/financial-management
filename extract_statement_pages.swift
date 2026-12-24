import Foundation
import PDFKit

let root = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let providers = ["American Express", "Bank of America", "Chase Bank", "First National Bank of Omaha", "Goldman Sachs", "Gusto"]
var records: [[String: Any]] = []
for provider in providers {
    let folder = root.appendingPathComponent(provider, isDirectory: true)
    guard let files = try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil) else { continue }
    for file in files.sorted(by: { $0.lastPathComponent < $1.lastPathComponent }) where file.pathExtension.lowercased() == "pdf" {
        guard let document = PDFDocument(url: file), document.page(at: 0) != nil else { continue }
        let pages = (0..<document.pageCount).map { document.page(at: $0)?.string ?? "" }
        records.append(["provider": provider, "file": file.lastPathComponent, "pages": pages, "page_count": document.pageCount])
    }
}
let output = try JSONSerialization.data(withJSONObject: records, options: [.prettyPrinted, .sortedKeys])
FileHandle.standardOutput.write(output)
