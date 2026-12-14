; `tree-sitter tags` only accepts its own capture names, so @local.reference
; is used as the throwaway capture for #match? predicates.
; The component type is checked on the @definition.* capture, whose text
; starts with "BEGIN:<name>".

; vCard: named by its formatted name

((component
  (property
    name: (property_name) @local.reference
    value: (value) @name)) @definition.contact
  (#match? @definition.contact "^(?i)begin:vcard\r?\n")
  (#match? @local.reference "^(?i)fn$"))

; iCalendar: events, to-dos and journal entries, named by their summary

((component
  (property
    name: (property_name) @local.reference
    value: (value) @name)) @definition.event
  (#match? @definition.event "^(?i)begin:vevent\r?\n")
  (#match? @local.reference "^(?i)summary$"))

((component
  (property
    name: (property_name) @local.reference
    value: (value) @name)) @definition.todo
  (#match? @definition.todo "^(?i)begin:vtodo\r?\n")
  (#match? @local.reference "^(?i)summary$"))

((component
  (property
    name: (property_name) @local.reference
    value: (value) @name)) @definition.journal
  (#match? @definition.journal "^(?i)begin:vjournal\r?\n")
  (#match? @local.reference "^(?i)summary$"))

; iCalendar: time zones, named by their TZID

((component
  (property
    name: (property_name) @local.reference
    value: (value) @name)) @definition.timezone
  (#match? @definition.timezone "^(?i)begin:vtimezone\r?\n")
  (#match? @local.reference "^(?i)tzid$"))

; TZID parameters refer to a VTIMEZONE component

((parameter
  name: (parameter_name) @local.reference
  value: (parameter_value) @name) @reference.timezone
  (#match? @local.reference "^(?i)tzid$"))
