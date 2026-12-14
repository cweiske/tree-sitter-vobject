; Component delimiters

[
  "BEGIN:"
  "END:"
] @keyword

(component_name) @type

; Properties

(group) @module

(property_name) @property

; Parameters

(parameter_name) @attribute

(parameter_value) @string.special

(quoted_string) @string

; Values

(value) @string

(text) @string

(recur_part_name) @variable.parameter

(escape_sequence) @string.escape

; Punctuation

[
  ":"
  ";"
  "="
] @operator

[
  "."
  ","
] @punctuation.delimiter
