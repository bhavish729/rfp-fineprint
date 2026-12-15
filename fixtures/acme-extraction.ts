// HAND-WRITTEN reading of the Acme package, in the shape Claude returns. It is NOT pipeline output.
// Used by tests for the reconcile logic, and by EXTRACT_FIXTURE=1 to build the UI with no API key.
import type { Extraction } from '../server/extract.ts'

type Ref = (label: string, loc: string) => string
const ET = 'America/New_York'

export function build(ref: Ref): Extraction {
  const s = (label: string, loc: string, quote: string) => [{ ref: ref(label, loc), quote }]
  const when = (date: string, time: string, as_written: string, src: ReturnType<typeof s>) => ({ date, time, tz: time ? ET : '', as_written, src })
  const b4 = '4. Technology and Security'
  const ct = '2. Commercial Terms'
  return {
    buyer: { name: 'Acme Co', rfp_reference: 'ACME-SRC-2026-114', buying: 'Proposal and RFx response platform', src: s('RFP', 'header', 'ACME-SRC-2026-114') },
    headline: [
      { label: 'Why now', value: 'Quillstone ends Jun 30, 2027', src: s('RFP', '§1.3', 'expires on June 30, 2027 and will not be renewed') },
      { label: 'Goal', value: 'First drafts 50% faster', src: s('RFP', '§1.4', 'by at least 50% within 12 months of go-live') },
      { label: 'Goal', value: '+30% responses, no new hires', src: s('RFP', '§1.4', 'by 30%, without adding headcount') },
      { label: 'Volume', value: '~1,200 RFx a year', src: s('RFP', '§2.1', 'Approximately 1,200') },
    ],
    milestones: [
      { name: 'RFP issued', vendor_action: false, revised: [], stated: [when('2026-11-09', '', 'November 9, 2026', s('RFP', '§5.1', 'RFP issued to vendors | November 9, 2026'))] },
      {
        name: 'Intent to bid due', vendor_action: true, revised: [],
        stated: [
          when('2026-11-13', '14:00', 'November 13, 2026, 2:00 PM ET', s('RFP', '§5.1', 'Intent to bid due | November 13, 2026, 2:00 PM ET')),
          when('2025-11-13', '14:00', 'November 13th, 2025, 2:00 PM Eastern Time', s('RFP', '§5.3', '2:00 PM Eastern Time on November 13th, 2025')),
        ],
      },
      {
        name: 'Supplier questions due', vendor_action: true, revised: [],
        stated: [
          when('2026-11-18', '14:00', 'November 18, 2026, 2:00 PM ET', s('RFP', '§5.1', 'Supplier questions due | November 18, 2026, 2:00 PM ET')),
          when('2026-11-18', '14:00', 'November 18, 2026, 2:00 PM Eastern Time', s('RFP', '§4.2', 'by November 18, 2026, 2:00 PM Eastern Time')),
        ],
      },
      { name: 'Acme answers supplier questions', vendor_action: false, revised: [], stated: [when('2026-11-25', '', 'November 25, 2026', s('RFP', '§5.1', 'Acme responses to supplier questions | November 25, 2026'))] },
      { name: 'Acknowledge Addendum No. 1', vendor_action: true, revised: [], stated: [when('2026-11-30', '17:00', 'November 30, 2026, 5:00 PM ET', s('Addendum', 'header', 'Acknowledgement Required By | November 30, 2026, 5:00 PM ET'))] },
      {
        name: 'Proposals due (Closing Date)', vendor_action: true,
        stated: [
          when('2026-12-04', '17:00', 'December 4, 2026, 5:00 PM ET', s('RFP', '§5.1', 'Proposals due (Closing Date) | December 4, 2026, 5:00 PM ET')),
          when('2026-12-04', '17:00', 'December 4, 2026, 5:00 PM Eastern Time', s('RFP', 'header', 'December 4, 2026, 5:00 PM Eastern Time')),
        ],
        revised: [when('2026-12-11', '17:00', 'December 11, 2026, 5:00 PM ET', s('Addendum', '§1', 'December 4, 2026, 5:00 PM ET | December 11, 2026, 5:00 PM ET'))],
      },
      {
        name: 'Short-list notification', vendor_action: false,
        stated: [when('2026-12-18', '', 'December 18, 2026', s('RFP', '§5.1', 'Short-list notification | December 18, 2026'))],
        revised: [when('2027-01-08', '', 'January 8, 2027', s('Addendum', '§1', 'Short-list notification | December 18, 2026 | January 8, 2027'))],
      },
      {
        name: 'Finalist presentations', vendor_action: true,
        stated: [when('2027-01-11', '', 'Week of January 11, 2027', s('RFP', '§5.1', 'Finalist presentations | Week of January 11, 2027'))],
        revised: [when('2027-01-25', '', 'Week of January 25, 2027', s('Addendum', '§1', 'Week of January 11, 2027 | Week of January 25, 2027'))],
      },
      { name: 'Vendor selection', vendor_action: false, revised: [], stated: [when('2027-02-26', '', 'February 26, 2027', s('RFP', '§5.1', 'Vendor selection | February 26, 2027'))] },
      { name: 'Contract execution', vendor_action: false, revised: [], stated: [when('2027-03-01', '', 'March 2027', s('RFP', '§5.1', 'Contract execution | March 2027'))] },
      { name: 'Target go-live', vendor_action: false, revised: [], stated: [when('2027-04-01', '', 'Q2 2027', s('RFP', '§5.1', 'Target go-live | Q2 2027'))] },
    ],
    scoring: [
      { criterion: 'Functional fit', weight_pct: 25, where_assessed: 'Appendix B, tab 2', src: s('RFP', '§6.2', 'Appendix B, tab 2 | 25%') },
      { criterion: 'AI capabilities and governance', weight_pct: 20, where_assessed: 'Appendix B, tab 3', src: s('RFP', '§6.2', 'AI capabilities and governance | Appendix B, tab 3 | 20%') },
      { criterion: 'Security, privacy and technology', weight_pct: 15, where_assessed: 'Appendix B, tab 4', src: s('RFP', '§6.2', 'Security, privacy and technology | Appendix B, tab 4 | 15%') },
      { criterion: 'Implementation, migration and support', weight_pct: 10, where_assessed: 'Appendix B, tab 5', src: s('RFP', '§6.2', 'Implementation, migration and support | Appendix B, tab 5 | 10%') },
      { criterion: 'Total cost and commercial terms', weight_pct: 20, where_assessed: 'Appendix C', src: s('RFP', '§6.2', 'Total cost of ownership and commercial terms | Appendix C | 20%') },
      { criterion: 'Vendor profile, references, experience', weight_pct: 10, where_assessed: 'Appendix B, tabs 1 and 6', src: s('RFP', '§6.2', 'Appendix B, tabs 1 and 6 | 10%') },
    ],
    knockout_labels: { labels: ['Mandatory'], src: s('RFP', '§6.3', 'in Appendix B are assessed on a pass or fail basis') },
    stated_knockouts: [],
    withdrawn: [{ requirement_ids: ['BR-BC-1', 'BR-BC-2', 'BR-BC-3'], src: s('Addendum', '§2.2', 'were included in error and are withdrawn') }],
    contacts: [
      { name: 'Jordan Ellis', role: 'Key Contact', email: 'jordan.ellis@acmeco.example', src: s('RFP', '§4.1', 'Key Contact | Jordan Ellis, Senior Manager, Strategic Sourcing') },
      { name: 'Priya Raman', role: 'Backup Contact', email: 'priya.raman@acmeco.example', src: s('RFP', '§4.1', 'Backup Contact | Priya Raman, Sourcing Analyst') },
    ],
    contact_rule: { text: 'Contacting anyone else at Acme may disqualify us', src: s('RFP', '§4.1', 'may result in disqualification') },
    also_scoring: { text: 'Proposal CoE, IT, Information Security, Procurement, Legal', src: s('RFP', '§6.1', 'IT, Information Security, Procurement and Legal') },
    buying_groups: [
      { name: 'Asset Management - Institutional', size: '~20 writers, ~450 RFx a year', wants: 'Scalable library, strong search, clean migration; AI second', lead_with: 'search and migration', src: s('RFP', '§2.2', 'AI functionality is valued but is secondary') },
      { name: 'Insurance - Group Benefits', size: '~18 writers, ~650 RFx a year', wants: '60-70% complete AI first drafts in a few clicks', lead_with: 'AI drafting', src: s('RFP', '§2.2', 'produce a first draft that is 60-70% complete') },
      { name: 'Acme Europe Limited', size: '~7 writers, ~100 RFx a year', wants: 'EU institutional RFPs; EU data protection', lead_with: 'EU data residency', src: s('RFP', '§2.2', 'must comply with applicable EU data protection requirements') },
    ],
    unusual_terms: [
      { text: 'Payment 90 days from invoice', owner: 'Deal Desk', src: s('App C', `${ct} · row 3`, 'payment terms of 90 days') },
      { text: 'Fees start only after Acme accepts the Solution', owner: 'Deal Desk', src: s('App C', `${ct} · row 5`, 'only once Acme has accepted the Solution') },
      { text: 'Terminate for convenience on 30 days notice', owner: 'Legal', src: s('App C', `${ct} · row 4`, 'terminate for convenience with 30 days written notice') },
      { text: 'Increases capped at lower of 3% or CPI', owner: 'Deal Desk', src: s('App C', `${ct} · row 6`, 'capped at the lower of 3%') },
      { text: 'Fixed-price implementation, all-in', owner: 'Deal Desk', src: s('App C', `${ct} · row 12`, 'must be fixed price (not to exceed)') },
      { text: 'No charge for implementation training', owner: 'Deal Desk', src: s('App C', `${ct} · row 13`, 'Acme will not pay for training') },
      { text: 'Free proof of concept for up to 90 days', owner: 'Deal Desk', src: s('App C', `${ct} · row 21`, 'for up to 90 days at no cost to Acme') },
      { text: 'Service credits: 5% of monthly fee per 0.1% below target', owner: 'Legal', src: s('App C', '4. SLAs · row 12', '5% of the monthly fee for each 0.1% below') },
      { text: 'Offer must stay firm for 12 months', owner: 'Legal', src: s('RFP', '§5.6', 'open for acceptance for 12 months from the Closing Date') },
    ],
    watch_outs: [
      { text: '99.9% uptime says "must" but is High, not Mandatory', src: s('App B', `${b4} · row 7`, 'must provide at least 99.9% monthly availability') },
      { text: 'Full migration validated 30 days before Jun 30, 2027', src: s('App B', '5. Implementation and Support · row 6', 'no later than 30 days before the expiry') },
      { text: 'Contract terms (App D) only after signing an NDA', src: s('RFP', '§4.10', 'must sign a mutual non-disclosure agreement before receiving Appendix D') },
    ],
    team_questions: [
      { topic: 'Security', question: 'Can all Acme Europe data stay in the EU, including AI providers?', requirement_id: 'TS-3', src: s('App B', `${b4} · row 5`, 'only within the European Union') },
      { topic: 'Privacy', question: 'Can we confirm Acme data never trains shared models?', requirement_id: 'AI-4', src: s('App B', '3. AI Capabilities · row 6', 'will never be used to train or improve models') },
      { topic: 'Compliance', question: 'Do we flag claims for compliance review or link to ClearReview?', requirement_id: 'BR-CR-6', src: s('App B', '2. Business Requirements · row 31', 'can it integrate with ClearReview') },
    ],
    team_tasks: [
      { role: 'Solutions Engineer', task: 'AI and security answers; 2-hour scripted finalist demo', src: s('RFP', '§6.5', 'scripted demonstration using Acme sample content') },
      { role: 'Proposal Manager', task: 'Appendix B and a 3-page executive summary', src: s('RFP', '§5.2', 'must not exceed 3 pages') },
      { role: 'Deal Desk', task: 'Appendix C pricing in USD, 1, 3 and 5-year terms', src: s('RFP', '§7.1', 'All pricing must be provided in US Dollars') },
      { role: 'Legal', task: 'Appendix D contract and security schedule', src: s('RFP', '§7.2', 'either accept each clause or propose changes as tracked changes') },
    ],
  }
}
