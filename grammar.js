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
 * Line folding (CRLF followed by a space or tab) may occur anywhere per
 * the RFCs. Parameters and values accept embedded folds; property,
 * component and group names do not, because they start the line and
 * real-world software never folds that early.
 * Names are case-insensitive (RFC 5545 3.1, RFC 6350 3.3).
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

import properties from './data/properties.json' with { type: 'json' };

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
 * Escape regex special characters.
 *
 * @param {string} text
 * @returns {string}
 */
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Case-insensitive keyword token.
 *
 * @param {string} word
 * @returns {RegExp}
 */
const keyword = (word) => new RegExp(escapeRegExp(word), 'i');

/**
 * Case-insensitive token matching any of the given names.
 *
 * @param {string[]} names
 * @returns {RegExp}
 */
const anyKeyword = (names) => new RegExp(
  '(' + names.map(escapeRegExp).join('|') + ')',
  'i',
);

/**
 * Property names grouped by how their value is split,
 * taken from data/properties.json. A name must have the same
 * value kind in vCard and iCalendar, because the grammar
 * does not know which format it is parsing.
 *
 * @returns {Record<string, string[]>}
 */
const propertiesByValueKind = () => {
  /** @type {Record<string, string>} */
  const kinds = {};
  for (const format of ['vcard', 'icalendar']) {
    for (const [name, def] of Object.entries(properties[format].properties)) {
      if (kinds[name] && kinds[name] !== def.value) {
        throw new Error(
          `${name}: value kind "${def.value}" in ${format} conflicts with "${kinds[name]}"`,
        );
      }
      kinds[name] = def.value;
    }
  }
  /** @type {Record<string, string[]>} */
  const byKind = { list: [], structured: [], recur: [] };
  for (const [name, kind] of Object.entries(kinds)) {
    if (kind !== 'single') {
      byKind[kind].push(name);
    }
  }
  return byKind;
};

const VALUE_KINDS = propertiesByValueKind();

/**
 * ";"-separated parameter list of a property.
 *
 * @param {GrammarSymbols<string>} $
 * @returns {RuleOrLiteral}
 */
const parameters = ($) => repeat(seq(';', field('parameter', $.parameter)));

export default grammar({
  name: 'vobject',

  // Whitespace is significant: values may start or end with spaces.
  extras: _ => [],

  // Known property names are keywords of the identifier token,
  // so "NOTE" is not lexed as "N" followed by garbage.
  word: $ => $._identifier,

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

    // The property name decides how the value is split.
    property: $ => seq(
      optional(seq(field('group', $.group), '.')),
      choice(
        seq(
          field('name', $.property_name),
          parameters($),
          ':',
          optional(field('value', $.value)),
        ),
        seq(
          field('name', alias($._list_property_name, $.property_name)),
          parameters($),
          ':',
          optional(field('value', $.list_value)),
        ),
        seq(
          field('name', alias($._structured_property_name, $.property_name)),
          parameters($),
          ':',
          optional(field('value', $.structured_value)),
        ),
        seq(
          field('name', alias($._recur_property_name, $.property_name)),
          parameters($),
          ':',
          optional(field('value', $.recur_value)),
        ),
      ),
    ),

    // A group may also be named like a property with a split value
    group: $ => choice(
      $._identifier,
      $._list_property_name,
      $._structured_property_name,
      $._recur_property_name,
    ),

    property_name: $ => $._identifier,

    _list_property_name: _ => anyKeyword(VALUE_KINDS.list),

    _structured_property_name: _ => anyKeyword(VALUE_KINDS.structured),

    _recur_property_name: _ => anyKeyword(VALUE_KINDS.recur),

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

    // Long lines get folded in their parameters, so folds are accepted
    // here, but not in property and component names.
    parameter_name: $ => $._folded_identifier,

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

    // CATEGORIES:a,b,c  (empty items are allowed: "a,,c")
    list_value: $ => choice(
      seq(
        alias($._list_text, $.text),
        repeat(seq(',', optional(alias($._list_text, $.text)))),
      ),
      repeat1(seq(',', optional(alias($._list_text, $.text)))),
    ),

    // N:Public;John;Quinlan,Q.;Mr.;Esq.
    // Empty fields have no node; count the ";" to get field positions.
    structured_value: $ => choice(
      seq($.field, repeat(seq(';', optional($.field)))),
      repeat1(seq(';', optional($.field))),
    ),

    field: $ => choice(
      seq($.text, repeat(seq(',', optional($.text)))),
      repeat1(seq(',', optional($.text))),
    ),

    // RRULE:FREQ=WEEKLY;BYDAY=MO,TU;UNTIL=19971224T000000Z
    recur_value: $ => seq(
      $.recur_part,
      repeat(seq(';', optional($.recur_part))),
    ),

    recur_part: $ => seq(
      field('name', alias($._folded_identifier, $.recur_part_name)),
      '=',
      optional(seq(
        field('value', $.text),
        repeat(seq(',', field('value', $.text))),
      )),
    ),

    // A single item inside a split value
    text: $ => repeat1(choice(
      $._field_text,
      $.escape_sequence,
    )),

    _list_text: $ => repeat1(choice(
      $._list_chunk,
      $.escape_sequence,
    )),

    _field_text: _ => folded('[^\\\\;,\\r\\n]'),

    _list_chunk: _ => folded('[^\\\\,\\r\\n]'),

    // \\ \; \, \n \N; a backslash at the end of a line stays literal
    escape_sequence: _ => /\\[^\r\n]?/,

    // ALPHA / DIGIT / "-" per spec; "_" appears in the wild.
    // Property, component and group names: no line folds.
    _identifier: _ => /[A-Za-z0-9_-]+/,

    // Parameter names and recurrence rule parts may contain line folds
    _folded_identifier: _ => folded('[A-Za-z0-9_-]'),

    // One or more line breaks; blank lines are tolerated
    _eol: _ => /(\r?\n)+/,
  },
});
