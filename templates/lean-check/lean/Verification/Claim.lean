import Lean

/-! `@[claim "k7m2q"]` ties a declaration to the note block with that label.
`@[assumed]` marks a `Prop` definition used as a hypothesis that is not proved yet. -/

open Lean

syntax (name := claim) "claim" str : attr

initialize claimAttr : ParametricAttribute String ← registerParametricAttribute {
  name := `claim
  descr := "label of the note block that this declaration states"
  getParam := fun _ stx => match stx with
    | `(attr| claim $label:str) => return label.getString
    | _ => throwError "write @[claim \"label\"]" }

initialize assumedAttr : TagAttribute ←
  registerTagAttribute `assumed "a hypothesis that is not proved yet"
