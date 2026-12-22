// The posters the library's tiles draw (library window design 5.10, plan L3 Task 15). A row carries a poster's path only when Node sent
// one for a video that is certainly no session and Library.swift's allowedPoster held it; this file only draws what that let through.
// A poster is read off the main thread, from a file opened without following a link, and never when Dropbox has not brought it down
// (a dataless file would be fetched by the read). Any failure gives no picture, and the tile stays the plain one.
import AppKit
import ImageIO

/// What `st_flags` says of a file whose contents are in the cloud only (SF_DATALESS).
private let datalessFlag: UInt32 = 0x4000_0000
/// The most a poster file may weigh to be read (posters are 288 pixels wide; Node sends none above this either: edit.js POSTER_MOST_BYTES).
private let mostBytes = 524_288
/// The longest side of the picture kept: a poster's own 288 pixels, which for an upright clip leaves 162 across, a little over twice the tile's 72 points.
private let thumbnailPixels = 288
/// How long a poster's answer, a picture or none, stands before its file is looked at again.
private let looksAgain: TimeInterval = 30

/// The poster of a file as it was when read: its size and its modification time, in nanoseconds.
private struct PosterStamp: Equatable {
    let size: Int64
    let changed: Int64
}

/// What one read of a poster found.
private enum PosterRead {
    /// The file is as it was: the picture already kept stands.
    case same
    /// The file is not a poster this window may read now: no picture.
    case none
    case picture(NSImage, PosterStamp)
}

/// The picture of `path`, or why not: nothing is read of a link, a file that is not plain, one in the cloud only or one too large.
/// It asks the file itself, by the descriptor it opened with O_NOFOLLOW, so that a link put there after Library.swift looked is not
/// followed. It never runs on the main thread.
private func readPoster(_ path: String, known: PosterStamp?) -> PosterRead {
    let fd = open(path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
    if fd < 0 { return .none }
    let handle = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
    var found = stat()
    guard fstat(fd, &found) == 0, (found.st_mode & S_IFMT) == S_IFREG, found.st_flags & datalessFlag == 0,
        found.st_size > 0, Int(found.st_size) <= mostBytes else { return .none }
    let stamp = PosterStamp(size: Int64(found.st_size), changed: Int64(found.st_mtimespec.tv_sec) * 1_000_000_000 + Int64(found.st_mtimespec.tv_nsec))
    if stamp == known { return .same }
    guard let data = try? handle.readToEnd(), data.count == Int(found.st_size), let source = CGImageSourceCreateWithData(data as CFData, nil) else { return .none }
    let options: [CFString: Any] = [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceThumbnailMaxPixelSize: thumbnailPixels
    ]
    guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return .none }
    return .picture(NSImage(cgImage: image, size: .zero), stamp)
}

/// The tiles' posters: a cache by path, size and modification time. `image(for:)` answers at once with the picture kept or none, and
/// has a background queue read one it has not, or look again at one it has not looked at for 30 seconds; a picture read is published,
/// and the rows draw it. A change to the file (its size or time) makes a new picture; a file that goes gives none.
@MainActor
final class PosterImages: ObservableObject {
    private struct Kept {
        var stamp: PosterStamp?
        var looked: Date
    }

    /// The pictures kept, by path; what the rows draw.
    @Published private var pictures: [String: NSImage] = [:]
    /// What each path was last found to be, and when: not published, since asking is part of drawing.
    private var kept: [String: Kept] = [:]
    private var reading: Set<String> = []
    private let queue = DispatchQueue(label: "com.thebrimm.studio.posters", qos: .utility)

    /// The row's poster, or nil: the row has none, or it is not read yet, or it could not be.
    func image(for row: LibraryRow) -> NSImage? {
        guard let path = row.poster else { return nil }
        let now = Date()
        if !reading.contains(path), kept[path].map({ now.timeIntervalSince($0.looked) >= looksAgain }) ?? true {
            reading.insert(path)
            let known = kept[path]?.stamp
            queue.async { [weak self] in
                let read = readPoster(path, known: known)
                Task { @MainActor [weak self] in self?.finished(path, read) }
            }
        }
        return pictures[path]
    }

    private func finished(_ path: String, _ read: PosterRead) {
        reading.remove(path)
        let now = Date()
        switch read {
        case .same:
            kept[path]?.looked = now
        case .none:
            kept[path] = Kept(stamp: nil, looked: now)
            if pictures[path] != nil { pictures[path] = nil }
        case .picture(let image, let stamp):
            kept[path] = Kept(stamp: stamp, looked: now)
            pictures[path] = image
        }
    }
}
