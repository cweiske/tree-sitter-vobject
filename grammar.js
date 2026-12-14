/**
 * @file vObject (vCard and iCalendar) grammar for tree-sitter
 * @author Christian Weiske <cweiske+tree-sitter@cweiske.de>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

export default grammar({
  name: "vobject",

  rules: {
    // TODO: add the actual grammar rules
    source_file: $ => "hello"
  }
});
