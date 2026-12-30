---
name: engine-unreal
description: "Unreal Engine C++ game engineering guardrails - UCLASS/UPROPERTY/UDataAsset architecture, strict binary .uasset boundaries, UBT/Automation tests and Editor Python/MCP bridges. Load only when repository markers indicate an Unreal project."
---

# Unreal Engine

Put durable systems and tuning contracts in clean C++, respect the binary `.uasset`/`.umap` boundary strictly, and verify through real builds and Automation tests (Article 1, Article 2, Article 3, Article 5, Article 6).

## Binary `.uasset` & `.umap` boundary (strict)

- **Never edit binary assets as text (Article 4, Article 5):** Never write, patch or attempt to parse `.uasset` or `.umap` binary files directly.
- **Safe Blueprint/Level/Asset authoring:** Inspect or mutate Blueprints, DataAssets and Levels strictly via an **Unreal Editor Python script** (`unreal` module) or a connected **Unreal MCP** server. If neither bridge is available in the session, implement the clean C++ base/contract and list the exact minimal Editor/Blueprint wiring steps under **Next steps**—never fake asset changes.
- **Skip cache directories:** Never search or edit `Intermediate/`, `Binaries/`, `DerivedDataCache/` or `Saved/` (`repomap.mjs` excludes these automatically).

## C++ architecture & Unreal reflection hygiene

- **C++ core, Blueprint-friendly surface (Article 2, Article 3):** Implement core mechanics, state machines and tuning schemas in C++ (`UCLASS`, `USTRUCT`, `UDataAsset`, `UGameInstanceSubsystem`, `UWorldSubsystem`, Enhanced Input, and Gameplay Ability System only when complexity earns it—Article 1). Expose clean `EditDefaultsOnly`, `BlueprintReadOnly` and `BlueprintCallable` hooks for designers.
- **Reflection & GC safety (Article 5):** Mark every UObject pointer field with `UPROPERTY()` (prefer `TObjectPtr<T>` for owned references and `TWeakObjectPtr<T>` for non-owning observers); guard validity with `IsValid(...)`; clear timers (`FTimerHandle`) and unbind delegates in `EndPlay`/`Deinitialize` (Article 4).
- **Tick & compile hygiene (Article 1, Article 11):** Disable `PrimaryActorTick.bCanEverTick = false` unless per-frame ticking is genuinely needed—prefer timers, Enhanced Input triggers or delegates. Forward-declare types in `.h` headers and keep `#include`s minimal in `Public/` headers to avoid rebuild cascades (check impact with `scout`'s `repomap.mjs blast <header>`).
- **Module dependencies:** Keep `*.Build.cs` `PublicDependencyModuleNames` / `PrivateDependencyModuleNames` minimal and explicit; do not add unused engine modules.
- **Slate UI 9-slice scaling trap:** `ESlateBrushDrawType::Box` computes 9-slice corner margins from the raw texture's `ActualSize` rather than logical `Brush->ImageSize`, which collapses short buttons and narrow pills into pinched diamond/football shapes. When rendering high-DPI `@2x` sculpted UI sprites at compact widget sizes, render pixel-exact 9-quad UV subregions (or appropriately scaled source slices) and verify with 2x zoomed crops.

## Verification & proof loop (Article 6)

- Check available tooling before running commands:
  - **Build check:** Run `UnrealBuildTool` (or the project's configured build command) for the Editor target so UHT reflection and C++ linking are proved.
  - **Automated & visual tests:** Run `UnrealEditor-Cmd <Project.uproject> -ExecCmds="Automation RunTests <Filter>; Quit" -unattended -nop4 -NullRHI` for logic tests (or without `-NullRHI` for Functional / Screenshot Comparison tests saving PNGs outside Git), plus `stat unit` / draw-call budgets when profiling.
  - **Honest gap reporting:** If Unreal Engine CLI and Unreal MCP are unavailable in the current environment, run available static/header checks, verify `#include` / `Build.cs` consistency, and report the uncompiled/unrun gap plainly under **Gaps & uncertainty**.
