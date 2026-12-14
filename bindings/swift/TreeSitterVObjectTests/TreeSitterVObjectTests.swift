import XCTest
import SwiftTreeSitter
import TreeSitterVObject

final class TreeSitterVObjectTests: XCTestCase {
    func testCanLoadGrammar() throws {
        let parser = Parser()
        let language = Language(language: tree_sitter_vobject())
        XCTAssertNoThrow(try parser.setLanguage(language),
                         "Error loading vObject grammar")
    }
}
