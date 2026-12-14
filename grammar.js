/**
 * @file vObject (vCard and iCalendar) grammar for tree-sitter
 * @author Christian Weiske <cweiske+tree-sitter@cweiske.de>
 * @license MIT
 *
 * Covers the content line syntax shared by
 * - vCard 2.1, 3.0 (RFC 2425/2426) and 4.0 (RFC 6350)
 * - vCalendar 1.0 and iCalendar (RFC 2445/5545)
 *
 *   contentline = [group "."] name *(";" param) ":" value CRLF
 *
 * Line folding (CRLF followed by a space or tab) may occur anywhere,
 * so every multi-character token accepts embedded folds.
 * Names are case-insensitive (RFC 5545 3.1, RFC 6350 3.3).
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

// CRLF (or bare LF) followed by a single whitespace character
const FOLD = '\\r?\\n[ \\t]';

/**
 * Build a regex matching one or more characters of `charClass`,
 * with line folds allowed anywhere in between.
 *
 * @param {string} charClass
 * @returns {RegExp}
 */
const folded = (charClass) => new RegExp(`(${charClass}|${FOLD})+`);

/**
 * Case-insensitive keyword token.
 *
 * @param {string} word
 * @returns {RegExp}
 */
const keyword = (word) => new RegExp(
  word.split('').map((c) => `[${c.toLowerCase()}${c.toUpperCase()}]`).join(''),
);

export default grammar({
  name: 'vobject',

  // Whitespace is significant: values may start or end with spaces.
  extras: _ => [],

  rules: {
    // Lines are separated (not terminated) by newlines,
    // so that files without a trailing newline parse cleanly.
    source_file: $ => seq(
      optional($._eol),
      optional(seq(
        $._item,
        repeat(seq($._eol, $._item)),
        optional($._eol),
      )),
    ),

    _item: $ => choice(
      $.component,
      $.property,
    ),

    component: $ => seq(
      $.begin,
      repeat(seq($._eol, $._item)),
      $._eol,
      $.end,
    ),

    // The colon is part of the keyword token so that the longest match
    // wins against identifiers: "BEGIN:" is a keyword, while "BEGINNING:"
    // or "END;X=1:" are ordinary property names.
    begin: $ => seq(
      alias(keyword('BEGIN:'), 'BEGIN:'),
      field('name', $.component_name),
    ),

    end: $ => seq(
      alias(keyword('END:'), 'END:'),
      field('name', $.component_name),
    ),

    component_name: $ => $._identifier,

    property: $ => seq(
      optional(seq(field('group', $.group), '.')),
      field('name', $.property_name),
      repeat(seq(';', field('parameter', $.parameter))),
      ':',
      optional(field('value', $.value)),
    ),

    group: $ => $._identifier,

    property_name: $ => $._identifier,

    // "TYPE=work,voice" or a vCard 2.1 bare parameter like "HOME"
    parameter: $ => seq(
      field('name', $.parameter_name),
      optional(seq(
        '=',
        optional(seq(
          field('value', $.parameter_value),
          repeat(seq(',', field('value', $.parameter_value))),
        )),
      )),
    ),

    parameter_name: $ => $._identifier,

    parameter_value: $ => choice(
      $.quoted_string,
      $._param_text,
    ),

    quoted_string: _ => new RegExp(`(${FOLD})*"([^"\\r\\n]|${FOLD})*"`),

    // RFC 6868 caret escapes (^n, ^^, ^') are plain characters here
    _param_text: _ => folded('[^";:,\\r\\n]'),

    value: $ => repeat1(choice(
      $._value_text,
      $.escape_sequence,
    )),

    _value_text: _ => folded('[^\\\\\\r\\n]'),

    // \\ \; \, \n \N; a backslash at the end of a line stays literal
    escape_sequence: _ => /\\[^\r\n]?/,

    // ALPHA / DIGIT / "-" per spec; "_" appears in the wild
    _identifier: _ => folded('[A-Za-z0-9_-]'),

    // One or more line breaks; blank lines are tolerated
    _eol: _ => /(\r?\n)+/,
  },
});
