import Lean
import Verification

/-! Writes one entry per `@[claim]` declaration to the file named by `RW_CHECK_OUT`. -/

open Lean Meta

def ownModule (env : Environment) (n : Name) : Option Name := do
  let i ← env.getModuleIdxFor? n
  let m := env.header.moduleNames[i.toNat]!
  if m.getRoot == `Verification then some m else none

/-- What the meaning of a constant rests on. The proof of a theorem is left out. -/
def parts (env : Environment) (c : ConstantInfo) : List Expr :=
  c.type :: match c with
    | .defnInfo d => [d.value]
    | .inductInfo i => i.ctors.filterMap fun k => (env.find? k).map (·.type)
    | _ => []

/-- This project's constants that the statement reaches through definitions. -/
partial def reach (env : Environment) (seen : NameSet) : List Name → NameSet
  | [] => seen
  | n :: todo =>
    if seen.contains n || (ownModule env n).isNone then reach env seen todo else
    match env.find? n with
    | none => reach env seen todo
    | some c => reach env (seen.insert n) ((parts env c).foldl (fun acc e => e.getUsedConstants.toList ++ acc) todo)

def entry (env : Environment) (c : ConstantInfo) (label : String) (module : Name) : MetaM Json := do
  let used := (reach env {} (((parts env c).foldl (fun acc e => e.getUsedConstants.toList ++ acc) []))).toList
  let assumes := used.filter (assumedAttr.hasTag env)
  let axioms ← collectAxioms c.name
  let stage := match c with
    | .thmInfo _ => if axioms.contains ``sorryAx then "statement" else if assumes.isEmpty then "proved" else "conditional"
    | _ => if axioms.contains ``sorryAx then "statement" else "definition"
  let line := (← findDeclarationRanges? c.name).map (·.range.pos.line)
  let lean := (← IO.getEnv "RW_CHECK_LEAN").getD "lean"
  let word := match c with | .thmInfo _ => "theorem " | .axiomInfo _ => "axiom " | _ => "def "
  let signature := (← PrettyPrinter.ppSignature c.name).fmt.pretty 90
  return Json.mkObj ([("label", toJson label), ("name", toJson c.name.toString),
    ("file", toJson s!"{lean}/{"/".intercalate (module.components.map toString)}.lean"),
    ("statement", toJson (word ++ signature)), ("stage", toJson stage),
    ("assumes", toJson (assumes.map toString)), ("axioms", toJson (axioms.map toString))]
    ++ (line.map fun l => ("line", toJson l)).toList)

#eval show MetaM Unit from do
  let env ← getEnv
  let some out ← IO.getEnv "RW_CHECK_OUT" | throwError "RW_CHECK_OUT is not set"
  let mut items := #[]
  for (n, c) in env.constants.map₁.toList do
    if let some m := ownModule env n then
      if let some label := claimAttr.getParam? env n then items := items.push (← entry env c label m)
  IO.FS.writeFile out (Json.mkObj [("version", toJson 1), ("items", Json.arr items), ("problems", Json.arr #[])]).compress
