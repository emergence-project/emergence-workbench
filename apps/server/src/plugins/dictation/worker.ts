// The installed server bundle carries the same Swift source as the development server.
// stdin is little-endian float32 PCM, framed by a 32-bit byte count. No microphone or socket.
export const workerSource = String.raw`
import whisper
import Foundation

private let digit: [Character: Int] = [
  "영": 0, "공": 0, "일": 1, "이": 2, "삼": 3, "사": 4, "오": 5, "육": 6, "칠": 7, "팔": 8, "구": 9,
]
private let scale: [Character: Int] = ["천": 1000, "백": 100, "십": 10]
private let dimensions = [
  ("시간", #"(?:(?:마이크로|나노|밀리|피코)?\s*초|[μµumnp]?s)"#),
  ("길이", #"(?:(?:마이크로|나노|밀리|센티|킬로)?\s*미터|[μµumnck]?m)"#),
  ("주파수", #"(?:(?:기가|메가|킬로)?\s*헤르츠|[GMk]?Hz)"#),
  ("비율", #"(?:퍼센트|%)"#),
]
private let unit = "(?:" + dimensions.map { $0.1 }.joined(separator: "|") + ")"
private let boundary =
  #"(?=$|[\s,.;:?!)]|입니다|이다|이고|이며|에서|으로|까지|부터|로|를|을|은|는|와|과|에|만|의|가|인|씩|보다|입니다)"#
private let spoken =
  #"(?<![\p{L}\d.])(?:마이너스\s*|플러스\s*)?[영공일이삼사오육칠팔구십백천](?:[ \t]*[영공일이삼사오육칠팔구십백천]){0,11}(?:\s*점(?:\s*[영공일이삼사오육칠팔구]){1,12})?"#
private func decimal(_ phrase: String) -> String? {
  var word = phrase.filter { !$0.isWhitespace }
  var sign = ""
  for (prefix, symbol) in [("마이너스", "-"), ("플러스", "+")] where word.hasPrefix(prefix) {
    sign = symbol
    word.removeFirst(prefix.count)
  }
  let parts = word.split(separator: "점")
  guard let whole = parts.first else { return nil }
  var total = 0
  var previous = 10000
  var pending: Int?
  for ch in whole {
    if let n = digit[ch] {
      guard pending == nil, n > 0 || whole.count == 1 else { return nil }
      pending = n
    } else if let k = scale[ch], k < previous {
      total += (pending ?? 1) * k
      previous = k
      pending = nil
    } else {
      return nil
    }
  }
  let fraction =
    parts.count == 2 ? "." + parts[1].compactMap { digit[$0] }.map(String.init).joined() : ""
  return sign + String(total + (pending ?? 0)) + fraction
}

// Keep ambiguous words as spoken. Limit conversion to a measurement with a known unit.
func normalize(_ source: String) -> (String, [String]) {
  let re = try! NSRegularExpression(pattern: spoken + "(?=\\s*" + unit + boundary + ")")
  var out = source
  var changes = [String]()
  for m in re.matches(in: source, range: NSRange(source.startIndex..., in: source)).reversed() {
    let r = Range(m.range, in: out)!
    let original = String(out[r])
    guard let value = decimal(original) else { continue }
    let prior = String(out[..<r.lowerBound])
    if prior.range(of: #"(?:[만억조점]|[0-9]\s*점)\s*$"#, options: .regularExpression) != nil {
      continue
    }
    if original == "이" && out[r.upperBound...].hasPrefix(" ") { continue }
    changes.append(original + " → " + value)
    out.replaceSubrange(r, with: value)
  }
  return (out, changes.reversed())
}

struct Inspection {
  var values = [String]()
  var warnings = [String]()
}
func inspect(_ text: String) -> Inspection {
  var result = Inspection()
  let contexts = [
    ("시간", #"(?:시간|지연|펄스\s*폭|주기|수명)"#),
    ("길이", #"(?:반경|파장|간격|거리|길이|직경)"#),
    ("주파수", #"(?:주파수|진동수|detuning|디튜닝)"#),
    ("비율", #"(?:충실도|확률|오류율)"#),
  ]
  let number = try! NSRegularExpression(pattern: #"[+−-]?\d+(?:[.,]\d+)?(?:[eE][+-]?\d+)?"#)
  for m in number.matches(in: text, range: NSRange(text.startIndex..., in: text)) {
    let r = Range(m.range, in: text)!
    let n = String(text[r])
    let rest = String(text[r.upperBound...].prefix(25)).trimmingCharacters(in: .whitespaces)
    let before = String(text[..<r.lowerBound].suffix(32))
    let expected = contexts.first {
      before.range(
        of: $0.1 + #"(?:은|는|이|가|을|를)?\s*[:=]?\s*$"#,
        options: [.regularExpression, .caseInsensitive]) != nil
    }?.0
    var found = false
    for (kind, pattern) in dimensions {
      guard let u = rest.range(of: "^" + pattern + boundary, options: .regularExpression) else {
        continue
      }
      let label = n + " " + String(rest[u])
      result.values.append(label)
      found = true
      if let expected = expected, expected != kind {
        result.warnings.append(label + " · " + expected + " 단위 확인")
      }
      if kind == "비율", expected != nil, let x = Double(n.replacingOccurrences(of: "−", with: "-")),
        x < 0 || x > 100
      {
        result.warnings.append(label + " · 범위 확인")
      }
      break
    }
    if !found {
      let part =
        n + String(rest.prefix(while: { !$0.isWhitespace && !",.?!".contains($0) }).prefix(12))
      if expected != nil
        || rest.range(
          of: #"^(?:[a-zA-Zμµ%]|마이크로|나노|밀리|메가|기가|헤르츠|초|미터)"#, options: .regularExpression) != nil
      {
        result.values.append(part)
        result.warnings.append(part + " · 단위 확인")
      }
    }
  }
  if text.range(of: spoken + "\\s*" + unit + boundary, options: .regularExpression) != nil {
    result.warnings.append("한글 수치 확인")
  }
  return result
}

// Only suggest a replacement in an explicit time context. Keep signs and precision.
func timeSuggestion(_ text: String) -> (label: String, corrected: String)? {
  let regex = try! NSRegularExpression(
    pattern: #"(?:시간|지연|펄스\s*폭|주기|수명)(?:은|는|이|가|을|를)?\s*[:=]?\s*([+−-]?\d+(?:\.\d+)?)(\s*nm\s*초)(?!과)"#
      + boundary)
  guard let m = regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)),
    let value = Range(m.range(at: 1), in: text), let unitRange = Range(m.range(at: 2), in: text)
  else { return nil }
  return (String(text[value]) + " ns로 수정", text.replacingCharacters(in: unitRange, with: " ns"))
}
func edit(_ input: String) -> (String, String) {
  var out = input
  var changes = [String]()
  for (pattern, to) in [
    (#"리드버그\s*블(?:록케이드|로케이트|록케이트)"#, "리드버그 블로케이드"),
    (#"레이저\s*(?:디튜닝|detuning)|laser\s*디튜닝"#, "laser detuning"),
  ] {
    let re = try! NSRegularExpression(
      pattern: "(?<![a-zA-Z가-힣])(?:" + pattern + ")(?=$|[ .,!?을를와과은는이가의에])",
      options: .caseInsensitive)
    for m in re.matches(in: out, range: NSRange(out.startIndex..., in: out)).reversed() {
      let r = Range(m.range, in: out)!
      changes.append(String(out[r]) + " → " + to)
      out.replaceSubrange(r, with: to)
    }
  }
  return (out, changes.isEmpty ? "사전 변경 없음" : changes.joined(separator: "   ·   "))
}

func decode(_ ctx: OpaquePointer, _ samples: UnsafeMutableBufferPointer<Float>) -> String? {
  guard samples.contains(where: { abs($0) > 0.004 }) else { return "" }
  guard let state = whisper_init_state(ctx) else { return nil }
  defer { whisper_free_state(state) }
  var p = whisper_full_default_params(WHISPER_SAMPLING_GREEDY)
  p.print_progress = false
  p.print_realtime = false
  p.print_timestamps = false
  p.print_special = false
  p.no_context = true
  p.n_threads = 4
  return "ko".withCString { lang in
    p.language = lang
    guard whisper_full_with_state(ctx, state, p, samples.baseAddress, Int32(samples.count)) == 0 else { return nil }
    return (0..<whisper_full_n_segments_from_state(state)).map {
      String(cString: whisper_full_get_segment_text_from_state(state, $0))
    }.joined().trimmingCharacters(in: .whitespacesAndNewlines)
  }
}
whisper_log_set({ _, _, _ in }, nil)
guard CommandLine.arguments.count == 2,
      let ctx = whisper_init_from_file_with_params_no_state(CommandLine.arguments[1], whisper_context_default_params()) else { exit(1) }
defer { whisper_free(ctx) }
while true {
  var count: UInt32 = 0
  guard fread(&count, 4, 1, stdin) == 1 else { break }
  guard count > 0, count <= 24 * 16000 * 4, count % 4 == 0 else { exit(2) }
  autoreleasepool {
    let audio = UnsafeMutableBufferPointer<Float>.allocate(capacity: Int(count)/4)
    defer {
      memset(audio.baseAddress!, 0, Int(count))
      audio.deallocate()
    }
    guard fread(audio.baseAddress, 1, Int(count), stdin) == Int(count),
          let raw = decode(ctx, audio) else { exit(3) }
    let text = normalize(edit(raw).0).0
    let result = ["text":text, "fix":timeSuggestion(text)?.corrected ?? ""]
    guard let data = try? JSONSerialization.data(withJSONObject: result) else { exit(4) }
    FileHandle.standardOutput.write(data)
    FileHandle.standardOutput.write(Data([10]))
  }
}
`
