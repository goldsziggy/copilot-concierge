---
name: copilot-concierge-routing
description: Route Concierge reviews to the team reviewer and add team review rules to implementation work.
---

# Team routing charter

| Role | Agent | Skills | Use when |
| --- | --- | --- | --- |
| reviewer | team-reviewer | team-review-rules | Reviews of plans and code changes |
| worker | copilot-concierge:concierge | development, team-review-rules | Implementation and self-checks |

Prefer a discovered exact agent ID; model pins are optional.
Preserve Concierge's handoff, approval state, delegation and reporting rules.
Honor available explicit routes before considering direct work. If a route or
preferred model is unavailable, report the gap and preserve applicable skills,
independent review, exact user restrictions and host permissions in any fallback.
