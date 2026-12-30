# Job Search Platforms

Community-maintained catalog. The agent consults it to decide where to search based on the user's profile.

## Alert Tracking (Passive Sourcing)

Platforms with configured alerts. The agent checks the `Job Alerts` folder in Gmail when `news` runs. The `radar` flow populates this table as it sets up alerts on each platform.

| Platform | URL | Profile | Alerts | Gmail Filter | Last review | Notes |
|---|---|---|---|---|---|---|
| Otta / WTTJ | otta.com / uk.welcometothejungle.com | — | — | no | 2026-08-22 | Redirected to WTTJ, no clear registration from AR |
| Torre | torre.co | ✅ (Google) | pending | no | 2026-08-22 | Account created, SPA doesn't render well in headless for alert config |
| Built In | builtin.com | ✅ (Google) | ✅ (email alerts on) | no | 2026-08-22 | Onboarding completed, email alerts enabled |
| YC Workatastartup | workatastartup.com | pending (manual) | — | no | 2026-08-22 | Requires manual YC account registration |
| We Work Remotely | weworkremotely.com | — | — | no | 2026-08-22 | Not yet configured |
| Google Careers | careers.google.com | ✅ (Google) | ✅ (search alert on) | no | 2026-08-22 | Software Engineer search alert activated |
| Meta Careers | metacareers.com | — | manual_login_needed | no | 2026-08-22 | Requires Meta login to save search |
| Amazon Jobs | amazon.jobs | — | manual_login_needed | no | 2026-08-22 | Requires Amazon account for alerts |
| Microsoft Careers | careers.microsoft.com | — | manual_login_needed | no | 2026-08-22 | Requires MS/LinkedIn/Google login for alerts |
| Vercel Careers | vercel.com/careers | — | manual_login_needed | no | 2026-08-22 | No public alert signup, Ashby board empty |
| Cloudflare Careers | cloudflare.com/careers | — | manual_login_needed | no | 2026-08-22 | No public alert signup, Greenhouse redirects |
| Datadog Careers | careers.datadoghq.com | — | ✅ (Talent Community) | no | 2026-08-22 | Joined Talent Community via Gem form |
| Snowflake Careers | careers.snowflake.com | — | ✅ (Talent Community) | no | 2026-08-22 | Joined Talent Community, Engineering/Americas |
| GitHub Careers | github.com/careers | — | ✅ (Talent Community) | no | 2026-08-22 | Joined GitHub Talent Community |
| Stripe Careers | stripe.com/careers | — | no alerts | no | 2026-08-22 | No alert feature on careers site |
| Zapier Careers | zapier.com/careers | — | no alerts | no | 2026-08-22 | No alert feature, Ashby board has no subscribe |
| OpenAI | openai.com/careers | — | ✅ (Google Alert) | no | 2026-08-22 | Google Alert: site:openai.com/careers |
| Anthropic | anthropic.com/careers | — | ✅ (Google Alert) | no | 2026-08-22 | Google Alert: site:anthropic.com/careers |

> **Gmail filter (two filters, improved 2026-08-14):**
> 1. **Dominios:** `from:(<domain1> OR <domain2> OR ... OR <ats-domain>)` → Skip Inbox → Apply label "Job Alerts". Cubre job boards + ATS (Greenhouse, Lever, Ashby, Workday, SmartRecruiters, Teamtailor, etc.) + career sites.
> 2. **Keywords (asunto):** `subject:(job OR jobs OR vacancy OR vacancies OR vacante OR vacantes OR empleo OR empleos OR hiring OR recruiter OR recruiters OR interview OR application OR "application received" OR "job alert" OR "job match" OR "job posting" OR "position available" OR "new role" OR "oportunidad laboral" OR "nueva vacante" OR "nuevo empleo" OR "oferta de empleo" OR position)` → Skip Inbox → Apply label "Job Alerts". Captura recruiters con dominios corporativos.
> **Ojo (lección):** no usar palabras genéricas solas como `trabajo`, `oportunidad`, `oferta`, `contratacion` en subject — generan falsos positivos de marketing (Samsung, KuCoin, avita). Usar frases compuestas específicas.

## General (high volume, all levels)

| Platform | URL | Role types | Seniority | Industries | Geography | Easy Apply | Anti-bot | Notes |
|---|---|---|---|---|---|---|---|---|
| LinkedIn | linkedin.com/jobs | All | All | All | Global | Yes (partial) | High | Highest volume. Detects automation. Official MCP available |
| Glassdoor | glassdoor.com | All | Mid-Senior | All | Global | No | Medium | Salary insights and company reviews |
| Indeed | indeed.com | All | All | All | Global | Yes | Medium | Capturable GraphQL API. Lots of noise |
| Remotive | remotive.com | Remote | All | Various | Global | No | Low | 125k+ remote jobs. Public API |
| RemoteFront | remotefront.com | Remote | All | Various | Global | No | Low | 154k+ jobs from direct career pages. No recruiters |
| RemoteOrNothing | remoteornothing.com | Remote | Mid-Senior | Tech | Global | No | Low | 100% remote only, no hybrid. Updates every 6h |
| RemNavi | remnavi.com | Remote | All | Various | Global | No | Low | Aggregator of 7 platforms. Real Remote Score |
| RemoteJobsGlobal | remotejobsglobal.com | Remote | All | Various | Global | No | Low | Worldwide remote only. 6k+ listings |
| Remote100K | linkedin.com/company/remote100k | Remote | Senior+ | Various | Global | No | Low | $100k+ remote only. Via LinkedIn |

## Tech / Dev-focused

| Platform | URL | Role types | Seniority | Industries | Geography | Easy Apply | Anti-bot | Notes |
|---|---|---|---|---|---|---|---|---|
| Get on Board | getonbrd.com | Tech | Mid-Senior | Tech/SaaS | Latam | No | Low | Rails form API. Seniority IDs: 4=Senior, 5=Expert |
| Wellfound | wellfound.com | Tech/Startup | Mid-Senior | Startups | Global | No | High | GraphQL APQ. OperationIds change per deploy. Filter by location |
| RemoteOK | remoteok.com | Remote/Tech | All | Tech | Global | No | Low | Public API. Tags by technology |
| Remote.co | remote.co | Remote | All | Various | Global | No | Low | Remote only. Limited volume |
| Remotely | remotely.works | Tech | Mid-Senior | US Startups | Latam→US | No | Low | Manual match. LATAM devs → US startups. USD salary |
| RemoteRocketship | remoterocketship.com | Tech | Mid-Senior | Tech | Global | No | Low | Filter by country. Good Latam listings |
| RemoteOtter | remoteotter.com | Tech/Leadership | Mid-Senior | Tech | Global | No | Low | 270+ engineering leadership roles |
| Remotery | remotery.co | Tech | Mid-Senior | Tech | Global | No | Low | Salary visible. Filter by country |
| YayRemote | yayremote.com | Tech | Mid-Senior | Tech | Global | No | Low | Worldwide roles. Salary visible |

## AI / ML specialized

| Platform | URL | Role types | Seniority | Industries | Geography | Easy Apply | Anti-bot | Notes |
|---|---|---|---|---|---|---|---|---|
| AIJobs.ai | aijobs.ai | AI/ML/Data | All | AI | Global | No | Low | Thousands of AI jobs. Startups + established |
| NeuralHire | neuralhire.ai | AI/ML/Data | Mid-Senior | AI | Global | No | Low | AI/ML only. Salary range on each listing |
| AIRoles | airoles.ai | AI/ML/Leadership | All | AI | Global | No | Low | Categories: AI Leader, AI Strategy, AI Safety |
| AIEngJobs | alastairrushworth.com/aiengjobs | AI Engineering | Mid-Senior | AI | Global | No | Low | RAG, agents, evals, inference. 3k+ roles. No ghost jobs |
| caio.pro | caio.pro | CAIO/VP AI/Head AI | Director+ | AI | Global | No | Low | C-level AI only. Verifies reporting line, comp, AI maturity |

## Engineering Leadership / Executive

| Platform | URL | Role types | Seniority | Industries | Geography | Easy Apply | Anti-bot | Notes |
|---|---|---|---|---|---|---|---|---|
| RoleZar | rolezar.ai | Eng Manager | Manager+ | Tech | Global | No | Low | Eng leadership only. Score against your profile. MCP-compatible |
| CTO Jobs HQ | ctojobshq.com | CTO/VP Eng | C-Level | Tech | Global | No | Low | Curated CTO roles manually. Full-time, fractional, contract |
| CTAIO | ctaio.dev | CTO/VP/Director | Director+ | Tech | Global | No | Low | 10k+ roles with salary data. Weekly newsletter |
| Next Kahuna | nextkahuna.com | Director+ | Director+ | Various | Global | No | N/A | Private network. Silent match. 85%+ match only. Invite-only |
| ExecThread | execthread.org | Executive | VP+ | Various | Global | No | N/A | Confidential executive jobs. Retained search firms |
| jobj.net | jobj.net | Tech | Mid-Senior | Tech | Global | No | Low | Private network. AI matching. 70%+ skill match gate |

## Latam-focused

| Platform | URL | Role types | Seniority | Industries | Geography | Easy Apply | Anti-bot | Notes |
|---|---|---|---|---|---|---|---|---|
| Computrabajo | computrabajo.com | Generalist | Junior-Mid | General | Latam | No | Low | Strong in AR/MX/CL. Custom dropdowns |
| Bumeran | bumeran.com | Generalist | Junior-Mid | General | Latam | No | Low | React-select dropdowns. Strong in AR |
| Workana | workana.com | Freelance/Remote | All | Various | Latam | No | Low | Mostly freelance. Not ideal for full-time |
| LatamCent | latamcent.com | Tech | Mid-Senior | Tech | Latam→US | No | Low | Staffing firm. Top 1% LATAM talent → US companies |
| ConexionHR | conexion-hr.com | Tech | Mid-Senior | Tech | Latam | No | Low | Tech Lead, architecture, event-driven. Remote AR |

## Optional discovery from a REST API

Use this when a job board provides a search API and the goal is a shortlist.
The browser workflow still handles reviewing the employer page and applying.

1. Set the search filters and a result cap for this run. Check the source's
   quota and stop before paid usage. If authentication is needed, use an
   environment variable outside tracked files. Send only explicit search
   filters, never the CV, profile or application history.
2. Read at most the agreed number of results across pages. Stop on a rate
   limit, a repeated cursor or the end of the feed. Map each result locally
   to `company`, `role`, `url` and `platform`. Keep the original application
   URL where available. Skip incomplete records.
3. Check the current user's pipeline locally, including every status.

   ```sh
   node scripts/db.js "SELECT company, role, url FROM applications WHERE user_id = <user_id>"
   ```

4. Put those rows **first** in a JSON array, then append the new records
   marked with `"discovered": true`. Pipe the array through the existing
   matcher from the repository root.

   ```sh
   node .agents/skills/job-matching/scripts/dedupe.mjs
   ```

   The first company and role match wins, even across platforms. Only show
   entries from `kept` marked `discovered`. Keep the combined input and
   matcher output local. A result is a lead, so leave `applications`
   unchanged until the normal application workflow runs.
