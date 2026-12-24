// Claude's words as plain shapes (plan L5 part 2, Task 3): paragraphs, headings, lists, tables and code, with marked words and web
// addresses. Nothing is loaded and nothing is run: an image is its words, HTML is characters, and a link shows its whole address,
// which is all that can be clicked (ruling W11). It imports only Foundation, so studio-check is compiled from it.
import Foundation

/// A run of words. A link's text is its whole address.
struct ChatSpan: Equatable {
    var text: String
    var medium: Bool
    var link: Bool
}

enum ChatBlock: Equatable {
    case paragraph([ChatSpan])
    case heading([ChatSpan])
    case code(String)
    /// An item of a list: its depth, 0 to 3, and its mark, "•" or "1.".
    case item(depth: Int, mark: String, [ChatSpan])
    /// Each row is as wide as the header.
    case table(header: [[ChatSpan]], rows: [[[ChatSpan]]])
}

/// The address as a URL she may open, or nil: http or https to a plain host with no user name, in plain ASCII from end to end, so
/// that what she reads is what she opens.
func chatLink(_ address: String) -> URL? {
    guard address.unicodeScalars.allSatisfy({ (0x21...0x7E).contains($0.value) }), !address.contains("\\") else { return nil }
    let lowered = address.lowercased()
    guard let scheme = ["https://", "http://"].first(where: { lowered.hasPrefix($0) }) else { return nil }
    let authority = address.dropFirst(scheme.count).prefix { !"/?#".contains($0) }
    let parts = authority.split(separator: ":", omittingEmptySubsequences: false)
    guard parts.count <= 2, let host = parts.first, !host.isEmpty, host.unicodeScalars.contains(where: isLetterOrDigit),
          host.unicodeScalars.allSatisfy({ isLetterOrDigit($0) || $0 == "." || $0 == "-" }),
          parts.count == 1 || (!parts[1].isEmpty && parts[1].unicodeScalars.allSatisfy { ("0"..."9").contains($0) }),
          let url = URL(string: address), url.host?.lowercased() == host.lowercased() else { return nil }
    return url
}

private func isLetterOrDigit(_ scalar: Unicode.Scalar) -> Bool {
    ("a"..."z").contains(scalar) || ("A"..."Z").contains(scalar) || ("0"..."9").contains(scalar)
}

// MARK: Lines

/// The reply's blocks, in order. It never fails, and reads its text in one pass.
func chatBlocks(_ text: String) -> [ChatBlock] {
    var lines = text.replacingOccurrences(of: "\r\n", with: "\n").components(separatedBy: "\n")
    if lines.last == "" { lines.removeLast() }
    var blocks: [ChatBlock] = []
    var paragraph: [String] = []
    // The list item being read, kept until something else comes, so that an indented line goes on with it.
    var item: (depth: Int, mark: String, lines: [String])?

    func close() {
        if !paragraph.isEmpty {
            blocks.append(.paragraph(spans(paragraph.joined(separator: "\n"))))
            paragraph = []
        }
        if let open = item {
            blocks.append(.item(depth: open.depth, mark: open.mark, spans(open.lines.joined(separator: "\n"))))
            item = nil
        }
    }

    var at = 0
    while at < lines.count {
        let raw = lines[at]
        at += 1
        let line = unquoted(raw)
        let trimmed = line.trimmingCharacters(in: .whitespaces)
        if trimmed.hasPrefix("```") {
            close()
            var code: [String] = []
            while at < lines.count, !lines[at].trimmingCharacters(in: .whitespaces).hasPrefix("```") {
                code.append(lines[at])
                at += 1
            }
            at += 1
            blocks.append(.code(code.joined(separator: "\n")))
        } else if trimmed.isEmpty {
            close()
        } else if isRule(trimmed) {
            close()
        } else if let title = heading(trimmed) {
            close()
            blocks.append(.heading(spans(title)))
        } else if trimmed.contains("|"), at < lines.count, isTableLine(unquoted(lines[at])) {
            close()
            at += 1
            let header = cells(trimmed)
            var rows: [[[ChatSpan]]] = []
            while at < lines.count {
                let next = unquoted(lines[at]).trimmingCharacters(in: .whitespaces)
                guard next.contains("|") else { break }
                var row = cells(next).prefix(header.count).map { spans($0) }
                while row.count < header.count { row.append([]) }
                rows.append(row)
                at += 1
            }
            blocks.append(.table(header: header.map { spans($0) }, rows: rows))
        } else if let found = listItem(line) {
            close()
            item = (found.depth, found.mark, [found.words])
        } else if item != nil, line.hasPrefix("  ") {
            item?.lines.append(trimmed)
        } else {
            if item != nil { close() }
            paragraph.append(trimmed)
        }
    }
    close()
    return blocks
}

/// A line without its quote marks.
private func unquoted(_ line: String) -> String {
    var rest = Substring(line)
    while true {
        let start = rest.drop { $0 == " " }
        guard start.first == ">" else { return String(rest) }
        rest = start.dropFirst()
        if rest.first == " " { rest = rest.dropFirst() }
    }
}

/// Whether a line is a rule: three or more of -, * or _ and nothing else but spaces.
private func isRule(_ line: String) -> Bool {
    var mark: Character?
    var count = 0
    for character in line where character != " " {
        guard "-*_".contains(character), mark == nil || mark == character else { return false }
        mark = character
        count += 1
    }
    return count >= 3
}

private func heading(_ line: String) -> String? {
    let marks = line.prefix { $0 == "#" }
    guard (1...6).contains(marks.count) else { return nil }
    let rest = line.dropFirst(marks.count)
    guard rest.first == " " else { return nil }
    return rest.trimmingCharacters(in: .whitespaces)
}

/// Whether a line is the one under a table's header: cells of dashes, with colons for the alignment.
private func isTableLine(_ line: String) -> Bool {
    let trimmed = line.trimmingCharacters(in: .whitespaces)
    guard trimmed.contains("-"), trimmed.contains("|") else { return false }
    return trimmed.allSatisfy { "|-: \t".contains($0) }
}

/// A table line's cells, split at its bars, one written "\|" kept in its cell.
private func cells(_ line: String) -> [String] {
    var inner = Substring(line)
    if inner.first == "|" { inner = inner.dropFirst() }
    if inner.last == "|" && !inner.hasSuffix("\\|") { inner = inner.dropLast() }
    var found: [String] = [""]
    var escaped = false
    for character in inner {
        if character == "|" && !escaped {
            found.append("")
        } else {
            found[found.count - 1].append(character)
        }
        escaped = character == "\\" && !escaped
    }
    return found.map { $0.trimmingCharacters(in: .whitespaces) }
}

private func listItem(_ line: String) -> (depth: Int, mark: String, words: String)? {
    var indent = 0
    var rest = Substring(line)
    while let first = rest.first, first == " " || first == "\t" {
        indent += first == "\t" ? 4 : 1
        rest = rest.dropFirst()
    }
    let mark: String
    if let first = rest.first, "-*+•".contains(first) {
        mark = "•"
        rest = rest.dropFirst()
    } else {
        let digits = rest.prefix { $0.isASCII && $0.isNumber }
        guard (1...9).contains(digits.count), let end = rest.dropFirst(digits.count).first, end == "." || end == ")" else { return nil }
        mark = "\(digits)."
        rest = rest.dropFirst(digits.count + 1)
    }
    guard rest.first == " " || rest.first == "\t" else { return nil }
    return (min(3, indent / 2), mark, rest.trimmingCharacters(in: .whitespaces))
}

// MARK: Words

/// One piece of a block's words before its marks are paired.
private enum Token {
    case words([Unicode.Scalar])
    case address([Unicode.Scalar])
    /// A mark of emphasis: what it is, and whether a pair was found for it.
    case mark([Unicode.Scalar], opens: Bool, paired: Bool)
}

/// The words of one block as spans: marks in pairs are taken off (two make Medium), code is left as it is, a link shows its words
/// and then its address, an image its words.
private func spans(_ text: String) -> [ChatSpan] {
    var tokens = tokenize(Array(text.unicodeScalars), links: true)
    pair(&tokens)
    var out: [ChatSpan] = []
    var strong = 0
    func add(_ scalars: [Unicode.Scalar], link: Bool) {
        guard !scalars.isEmpty else { return }
        var string = String.UnicodeScalarView()
        string.append(contentsOf: scalars)
        if let last = out.indices.last, !out[last].link, !link, out[last].medium == (strong > 0) {
            out[last].text.unicodeScalars.append(contentsOf: scalars)
        } else {
            out.append(ChatSpan(text: String(string), medium: strong > 0, link: link))
        }
    }
    for token in tokens {
        switch token {
        case .words(let scalars): add(scalars, link: false)
        case .address(let scalars):
            var string = String.UnicodeScalarView()
            string.append(contentsOf: scalars)
            add(scalars, link: chatLink(String(string)) != nil)
        case .mark(let mark, let opens, let paired):
            if !paired {
                add(mark, link: false)
            } else if mark.count == 2 && mark[0] != "~" {
                strong += opens ? 1 : -1
            }
        }
    }
    return out
}

private func isSpace(_ scalar: Unicode.Scalar?) -> Bool { scalar.map { $0.properties.isWhitespace } ?? true }

private func isAlnum(_ scalar: Unicode.Scalar?) -> Bool { scalar.map { $0.properties.isAlphabetic || $0.properties.numericType != nil } ?? false }

/// Where each opening bracket closes, `open` and `close` paired as they nest.
private func closings(_ s: [Unicode.Scalar], _ open: Unicode.Scalar, _ close: Unicode.Scalar) -> [Int: Int] {
    var stack: [Int] = []
    var found: [Int: Int] = [:]
    for (at, scalar) in s.enumerated() {
        if scalar == open { stack.append(at) } else if scalar == close, let start = stack.popLast() { found[start] = at }
    }
    return found
}

/// For each run of backticks, where the next run of the same length starts.
private func codeClosings(_ s: [Unicode.Scalar]) -> [Int: (start: Int, length: Int)] {
    var runs: [(start: Int, length: Int)] = []
    var at = 0
    while at < s.count {
        if s[at] != "`" {
            at += 1
            continue
        }
        var end = at
        while end < s.count && s[end] == "`" { end += 1 }
        runs.append((at, end - at))
        at = end
    }
    var next: [Int: Int] = [:]
    var found: [Int: (start: Int, length: Int)] = [:]
    for run in runs.reversed() {
        if let close = next[run.length] { found[run.start] = (close, run.length) }
        next[run.length] = run.start
    }
    return found
}

/// The pieces of a block's words. `links` is false inside a link's own words, which are never read as an address.
private func tokenize(_ s: [Unicode.Scalar], links: Bool) -> [Token] {
    let code = codeClosings(s)
    let squares = links ? closings(s, "[", "]") : [:]
    let rounds = links ? closings(s, "(", ")") : [:]
    var tokens: [Token] = []
    var words: [Unicode.Scalar] = []
    func flush() {
        if !words.isEmpty {
            tokens.append(.words(words))
            words = []
        }
    }
    var at = 0
    while at < s.count {
        let c = s[at]
        // A mark written with a backslash is a character.
        if c == "\\", at + 1 < s.count, "\\`*_[]()#+-.!|>~".unicodeScalars.contains(s[at + 1]) {
            words.append(s[at + 1])
            at += 2
            continue
        }
        if c == "`" {
            var end = at
            while end < s.count && s[end] == "`" { end += 1 }
            if let close = code[at] {
                var inner = Array(s[end..<close.start])
                if inner.count > 1 && inner.first == " " && inner.last == " " { inner = Array(inner.dropFirst().dropLast()) }
                words.append(contentsOf: inner)
                at = close.start + close.length
            } else {
                words.append(contentsOf: s[at..<end])
                at = end
            }
            continue
        }
        if links, c == "[" || (c == "!" && at + 1 < s.count && s[at + 1] == "[") {
            let image = c == "!"
            let start = image ? at + 1 : at
            if let end = squares[start], end + 1 < s.count, s[end + 1] == "(", let close = rounds[end + 1] {
                let label = Array(s[(start + 1)..<end])
                let target = Array(s[(end + 2)..<close])
                let address = Array(target.drop { isSpace($0) }.prefix { !isSpace($0) })
                if image {
                    words.append(contentsOf: label)
                } else {
                    flush()
                    var labelled = tokenize(label, links: false)
                    pair(&labelled)
                    tokens.append(contentsOf: labelled)
                    words.append(contentsOf: " (".unicodeScalars)
                    flush()
                    tokens.append(.address(address))
                    words.append(")")
                }
                at = close + 1
                continue
            }
        }
        if links, c == "h" || c == "H", !isAlnum(at > 0 ? s[at - 1] : nil), let end = addressEnd(s, at) {
            flush()
            tokens.append(.address(Array(s[at..<end])))
            at = end
            continue
        }
        if c == "*" || c == "_" || c == "~" {
            var end = at
            while end < s.count && s[end] == c { end += 1 }
            let before: Unicode.Scalar? = at > 0 ? s[at - 1] : nil
            let after: Unicode.Scalar? = end < s.count ? s[end] : nil
            var opens = !isSpace(after)
            var closes = !isSpace(before)
            // Underscores inside a word are part of it.
            if c == "_" {
                opens = opens && !isAlnum(before)
                closes = closes && !isAlnum(after)
            }
            let length = end - at
            // "~" marks only in twos; a longer run of the others is pairs and perhaps one more.
            if c == "~" && length != 2 {
                words.append(contentsOf: s[at..<end])
            } else if opens || closes {
                flush()
                var left = length
                while left > 0 {
                    let size = left >= 2 ? 2 : 1
                    tokens.append(.mark(Array(repeating: c, count: size), opens: opens, paired: false))
                    // Whether it may close as well is kept by a second mark of no width, read by pair().
                    if closes { tokens.append(.mark([], opens: false, paired: false)) }
                    left -= size
                }
            } else {
                words.append(contentsOf: s[at..<end])
            }
            at = end
            continue
        }
        words.append(c)
        at += 1
    }
    flush()
    return tokens
}

/// The end of a bare address starting at `at`, or nil when none starts there.
private func addressEnd(_ s: [Unicode.Scalar], _ at: Int) -> Int? {
    var head = String.UnicodeScalarView()
    head.append(contentsOf: s[at..<min(s.count, at + 8)])
    let start = String(head).lowercased()
    let scheme = start.hasPrefix("https://") ? 8 : start.hasPrefix("http://") ? 7 : 0
    guard scheme > 0 else { return nil }
    var end = at + scheme
    while end < s.count, !isSpace(s[end]), !"\"'`<>".unicodeScalars.contains(s[end]) { end += 1 }
    // Marks of emphasis round it are not part of it: an address seldom ends in "*", and in "_" only when "_" also leads it.
    let underscored = at > 0 && s[at - 1] == "_"
    while end > at + scheme, ".,;:!?)*".unicodeScalars.contains(s[end - 1]) || (underscored && s[end - 1] == "_") { end -= 1 }
    return end > at + scheme ? end : nil
}

/// Pairs each mark that closes with the nearest mark of its own kind that opened; a mark left alone stays a character.
private func pair(_ tokens: inout [Token]) {
    var open: [String: [Int]] = [:]
    var kept: [Token] = []
    var at = 0
    while at < tokens.count {
        let token = tokens[at]
        at += 1
        guard case .mark(let mark, let opens, let paired) = token, !paired, !mark.isEmpty else {
            if case .mark(let empty, _, _) = token, empty.isEmpty { continue }
            kept.append(token)
            continue
        }
        let closes: Bool
        if at < tokens.count, case .mark(let next, _, _) = tokens[at], next.isEmpty { closes = true } else { closes = false }
        var key = String.UnicodeScalarView()
        key.append(contentsOf: mark)
        let kind = String(key)
        if closes, let start = open[kind]?.popLast() {
            kept[start] = .mark(mark, opens: true, paired: true)
            kept.append(.mark(mark, opens: false, paired: true))
        } else {
            if opens { open[kind, default: []].append(kept.count) }
            kept.append(.mark(mark, opens: false, paired: false))
        }
    }
    tokens = kept
}
