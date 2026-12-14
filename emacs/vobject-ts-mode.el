;;; vobject-ts-mode.el --- Major mode for vCard and iCalendar using tree-sitter -*- lexical-binding: t; -*-

;; Author: Christian Weiske <cweiske+tree-sitter@cweiske.de>
;; URL: https://github.com/cweiske/tree-sitter-vobject
;; Version: 0.1.0
;; Package-Requires: ((emacs "29.1"))
;; Keywords: languages, calendar, data
;; SPDX-License-Identifier: MIT

;;; Commentary:

;; Major mode for vObject files (vCard .vcf and iCalendar .ics) based on
;; the tree-sitter-vobject grammar.
;;
;; Features:
;; - syntax highlighting
;; - imenu with contacts, events, to-dos, journal entries and time zones
;; - defun navigation (C-M-a, C-M-e) and which-function over components
;; - outline-minor-mode folding of components (Emacs 30+)
;;
;; Install the grammar once with:
;;
;;   M-x treesit-install-language-grammar RET vobject RET

;;; Code:

(require 'treesit)
(require 'seq)
(eval-when-compile (require 'rx))

(declare-function treesit-parser-create "treesit.c")
(declare-function treesit-node-type "treesit.c")
(declare-function treesit-node-text "treesit.c")
(declare-function treesit-node-child "treesit.c")
(declare-function treesit-node-children "treesit.c")
(declare-function treesit-node-child-by-field-name "treesit.c")

(add-to-list
 'treesit-language-source-alist
 '(vobject "https://github.com/cweiske/tree-sitter-vobject")
 t)

(defgroup vobject-ts nil
  "Major mode for vCard and iCalendar files using tree-sitter."
  :group 'languages
  :prefix "vobject-ts-")

(defcustom vobject-ts-mode-name-properties
  '("SUMMARY" "FN" "TZID" "NAME" "UID")
  "Properties used to name a component, in order of preference.
The first one found directly inside a component names it in imenu
and `which-function-mode'."
  :type '(repeat string)
  :group 'vobject-ts)

(defface vobject-ts-mode-property-name-face
  '((t :inherit font-lock-function-name-face))
  "Face for property names such as METHOD or DTSTART.
The default differs from `font-lock-string-face' used for values,
which `font-lock-property-name-face' does not in many themes."
  :group 'vobject-ts)

;;; Font lock

(defun vobject-ts-mode--font-lock-settings ()
  "Return the tree-sitter font-lock settings for `vobject-ts-mode'."
  (treesit-font-lock-rules
   :language 'vobject
   :feature 'structure
   '(["BEGIN:" "END:"] @font-lock-keyword-face
     (component_name) @font-lock-type-face)

   :language 'vobject
   :feature 'property
   '((group) @font-lock-constant-face
     (property_name) @vobject-ts-mode-property-name-face)

   :language 'vobject
   :feature 'parameter
   '((parameter_name) @font-lock-builtin-face
     (parameter_value) @font-lock-constant-face
     (quoted_string) @font-lock-string-face)

   :language 'vobject
   :feature 'value
   '((value) @font-lock-string-face
     (text) @font-lock-string-face
     (recur_part_name) @font-lock-property-use-face)

   :language 'vobject
   :feature 'escape
   :override t
   '((escape_sequence) @font-lock-escape-face)

   :language 'vobject
   :feature 'delimiter
   '([":" ";" "=" "," "."] @font-lock-delimiter-face)

   :language 'vobject
   :feature 'error
   :override t
   '((ERROR) @font-lock-warning-face)))

;;; Component names

(defun vobject-ts-mode--unfold (string)
  "Remove RFC 5545/6350 line folding from STRING."
  (replace-regexp-in-string (rx (? "\r") "\n" (any " \t")) "" string))

(defun vobject-ts-mode--component-type (node)
  "Return the upcased component name of component NODE, e.g. \"VEVENT\"."
  (when-let* ((begin (treesit-node-child node 0 t))
              (name (treesit-node-child-by-field-name begin "name")))
    (upcase (treesit-node-text name t))))

(defun vobject-ts-mode--property-value (node property)
  "Return the value of PROPERTY directly inside component NODE.
PROPERTY is an upcased property name.  Returns nil if it is missing."
  (catch 'found
    (dolist (child (treesit-node-children node t))
      (when (equal (treesit-node-type child) "property")
        (let ((name (treesit-node-child-by-field-name child "name"))
              (value (treesit-node-child-by-field-name child "value")))
          (when (and name value
                     (equal (upcase (treesit-node-text name t)) property))
            (throw 'found
                   (vobject-ts-mode--unfold (treesit-node-text value t)))))))))

(defun vobject-ts-mode--defun-name (node)
  "Return a name for component NODE.
Uses the first property of `vobject-ts-mode-name-properties' that NODE
has, or the component type."
  (when (equal (treesit-node-type node) "component")
    (or (seq-some (lambda (property)
                    (vobject-ts-mode--property-value node property))
                  vobject-ts-mode-name-properties)
        (vobject-ts-mode--component-type node))))

(defun vobject-ts-mode--component-p (type)
  "Return a predicate matching component nodes of TYPE, e.g. \"VEVENT\"."
  (lambda (node)
    (equal (vobject-ts-mode--component-type node) type)))

;;; Mode

;;;###autoload
(define-derived-mode vobject-ts-mode prog-mode "vObject"
  "Major mode for vCard and iCalendar files, powered by tree-sitter."
  :group 'vobject-ts

  ;; vObject has no comments.
  (setq-local comment-start "")
  (setq-local comment-end "")
  (setq-local indent-tabs-mode nil)

  (when (treesit-ready-p 'vobject)
    (treesit-parser-create 'vobject)

    ;; Font lock
    (setq-local treesit-font-lock-settings
                (vobject-ts-mode--font-lock-settings))
    (setq-local treesit-font-lock-feature-list
                '((structure)
                  (property)
                  (parameter value escape)
                  (delimiter error)))

    ;; Navigation and which-function
    (setq-local treesit-defun-type-regexp (rx bos "component" eos))
    (setq-local treesit-defun-name-function #'vobject-ts-mode--defun-name)
    (setq-local treesit-thing-settings
                `((vobject
                   (sentence ,(rx bos "property" eos)))))

    ;; Imenu
    (setq-local treesit-simple-imenu-settings
                (mapcar (lambda (entry)
                          (list (car entry)
                                (rx bos "component" eos)
                                (vobject-ts-mode--component-p (cdr entry))
                                nil))
                        '(("Contact" . "VCARD")
                          ("Event" . "VEVENT")
                          ("To-do" . "VTODO")
                          ("Journal" . "VJOURNAL")
                          ("Free/busy" . "VFREEBUSY")
                          ("Time zone" . "VTIMEZONE"))))

    ;; Folding with outline-minor-mode (Emacs 30+)
    (setq-local treesit-outline-predicate (rx bos "component" eos))

    (treesit-major-mode-setup)))

;;;###autoload
(add-to-list 'auto-mode-alist
             (cons (rx "." (or "vcf" "vcard" "ics" "ifb" "ical" "icalendar" "vcs")
                       eos)
                   'vobject-ts-mode))

(provide 'vobject-ts-mode)

;;; vobject-ts-mode.el ends here
