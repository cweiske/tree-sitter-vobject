package tree_sitter_vobject_test

import (
	"testing"

	tree_sitter "github.com/tree-sitter/go-tree-sitter"
	tree_sitter_vobject "github.com/cweiske/tree-sitter-vobject/bindings/go"
)

func TestCanLoadGrammar(t *testing.T) {
	language := tree_sitter.NewLanguage(tree_sitter_vobject.Language())
	if language == nil {
		t.Errorf("Error loading vObject grammar")
	}
}
