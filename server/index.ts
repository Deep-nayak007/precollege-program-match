import cors from 'cors'
import express from 'express'
import { PRECOLLEGE_PROGRAMS } from '../src/data/programs'
import { matchPrograms, sampleProfile } from '../src/lib/matcher'
import type {
  AdmissionStyle,
  FitTier,
  FocusArea,
  GradeLevel,
  PreCollegeProgram,
  ProgramMatch,
  ProgramModality,
  Region,
  StudentProfile,
} from '../src/types'

interface MatchOptionsInput {
  minimumScore?: unknown
  search?: unknown
  limit?: unknown
}

interface MatchRequestBody {
  profile?: Partial<StudentProfile>
  options?: MatchOptionsInput
}

interface CreateProgramInput {
  name?: unknown
  organization?: unknown
  focusArea?: unknown
  modality?: unknown
  region?: unknown
  averageCostUsd?: unknown
  durationWeeks?: unknown
  eligibleGrades?: unknown
  applicationDeadline?: unknown
  description?: unknown
}

interface MatchRunLog {
  id: string
  createdAt: string
  studentName: string
  topProgram: string
  topScore: number
  topTier: FitTier
  confidence: number
  returnedMatches: number
}

const PORT = Number(process.env.PORT || 8787)

const FOCUS_AREAS: FocusArea[] = [
  'computer-science',
  'engineering',
  'research',
  'business',
  'medicine',
  'policy-law',
  'humanities',
  'arts-design',
]

const REGIONS: Region[] = [
  'west',
  'northeast',
  'south',
  'midwest',
  'international',
  'remote-only',
]

const MODALITIES: ProgramModality[] = ['in-person', 'hybrid', 'online']

const GRADE_LEVELS: GradeLevel[] = ['8th', '9th', '10th', '11th', '12th', 'gap-year']

const ADMISSION_STYLES: AdmissionStyle[] = ['open', 'moderate', 'selective', 'highly-selective']

const MONTHS: Array<'jun' | 'jul' | 'aug'> = ['jun', 'jul', 'aug']

const runtimePrograms: PreCollegeProgram[] = [...PRECOLLEGE_PROGRAMS]
const runHistory: MatchRunLog[] = []

const app = express()

app.use(cors())
app.use(express.json({ limit: '1mb' }))

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

const toText = (value: unknown, fallback = ''): string => {
  if (typeof value !== 'string') {
    return fallback
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : fallback
}

const toNumber = (value: unknown, fallback: number): number => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

const toEnum = <T extends string>(value: unknown, allowed: T[], fallback: T): T => {
  if (typeof value !== 'string') {
    return fallback
  }
  return allowed.includes(value as T) ? (value as T) : fallback
}

const toEnumList = <T extends string>(value: unknown, allowed: T[], fallback: T[]): T[] => {
  if (!Array.isArray(value)) {
    return fallback
  }
  const list = value.filter((item): item is T => typeof item === 'string' && allowed.includes(item as T))
  return list.length > 0 ? list : fallback
}

const parseMajors = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    const fromArray = value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean)
    return fromArray.length > 0 ? fromArray : ['Any']
  }

  if (typeof value === 'string') {
    const fromString = value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
    return fromString.length > 0 ? fromString : ['Any']
  }

  return ['Any']
}

const normalizeProfile = (incoming: Partial<StudentProfile> | undefined): StudentProfile => {
  const base = sampleProfile()
  if (!incoming) {
    return base
  }

  return {
    studentName: toText(incoming.studentName, base.studentName),
    grade: toEnum(incoming.grade, GRADE_LEVELS, base.grade),
    gpa: clamp(toNumber(incoming.gpa, base.gpa), 0, 4),
    budgetUsd: clamp(toNumber(incoming.budgetUsd, base.budgetUsd), 0, 50000),
    interestedRegions: toEnumList(incoming.interestedRegions, REGIONS, base.interestedRegions),
    preferredModalities: toEnumList(incoming.preferredModalities, MODALITIES, base.preferredModalities),
    interests: toEnumList(incoming.interests, FOCUS_AREAS, base.interests),
    targetMajors: parseMajors(incoming.targetMajors),
    availabilityMonths: toEnumList(incoming.availabilityMonths, MONTHS, base.availabilityMonths),
    goal:
      incoming.goal === 'explore' ||
      incoming.goal === 'college-app-boost' ||
      incoming.goal === 'portfolio-project' ||
      incoming.goal === 'research-path'
        ? incoming.goal
        : base.goal,
    needsFinancialAid:
      typeof incoming.needsFinancialAid === 'boolean'
        ? incoming.needsFinancialAid
        : base.needsFinancialAid,
  }
}

const fitTierNarrative: Record<FitTier, string> = {
  'best-fit': 'clear first-choice fit',
  target: 'strong target fit',
  stretch: 'stretch option with upside',
  exploratory: 'exploratory option',
}

const buildCounselorSummary = (
  profile: StudentProfile,
  top: ProgramMatch | undefined,
): string => {
  if (!top) {
    return 'No strong fit yet. Adjust intake priorities and rerun matching.'
  }

  const goalText =
    profile.goal === 'college-app-boost'
      ? 'strengthen college admissions positioning'
      : profile.goal === 'portfolio-project'
        ? 'build portfolio-ready outcomes'
        : profile.goal === 'research-path'
          ? 'test-fit for research pathways'
          : 'explore majors with low risk'

  return `${top.program.name} is a ${fitTierNarrative[top.fitTier]} for your goal to ${goalText}. Confidence is ${top.confidence}%, with strongest signals in academics, interests, and logistics fit.`
}

const buildActionPlan = (profile: StudentProfile, top: ProgramMatch | undefined): string[] => {
  if (!top) {
    return ['Capture clearer target majors and availability windows to improve ranking precision.']
  }

  const steps: string[] = []
  steps.push(`Finalize your shortlist by ${top.program.applicationDeadline}.`)
  steps.push(`Start one artifact aligned to ${top.program.focusAreas.slice(0, 2).join(' + ')}.`)

  if (top.cautions.length > 0) {
    steps.push(`Mitigate this key risk first: ${top.cautions[0]}`)
  }

  if (profile.needsFinancialAid) {
    steps.push('Prepare scholarship essay and fee-waiver materials before application upload.')
  } else {
    steps.push('Plan budget and travel timeline now to avoid deadline bottlenecks.')
  }

  return steps.slice(0, 4)
}

const averageScore = (matches: ProgramMatch[]): number => {
  if (matches.length === 0) {
    return 0
  }
  const total = matches.reduce((sum, item) => sum + item.score, 0)
  return Math.round((total / matches.length) * 10) / 10
}

const averageConfidence = (matches: ProgramMatch[]): number => {
  if (matches.length === 0) {
    return 0
  }
  const total = matches.reduce((sum, item) => sum + item.confidence, 0)
  return Math.round((total / matches.length) * 10) / 10
}

const fitTierBreakdown = (matches: ProgramMatch[]): Record<FitTier, number> => {
  const counts: Record<FitTier, number> = {
    'best-fit': 0,
    target: 0,
    stretch: 0,
    exploratory: 0,
  }

  for (const match of matches) {
    counts[match.fitTier] += 1
  }

  return counts
}

const makeProgramFromInput = (input: CreateProgramInput): PreCollegeProgram => {
  const name = toText(input.name, 'Custom Program')
  const organization = toText(input.organization, 'Independent Partner')
  const focusArea = toEnum(input.focusArea, FOCUS_AREAS, 'computer-science')
  const modality = toEnum(input.modality, MODALITIES, 'hybrid')
  const region = toEnum(input.region, REGIONS, 'remote-only')
  const averageCostUsd = clamp(Math.round(toNumber(input.averageCostUsd, 1200)), 0, 50000)
  const durationWeeks = clamp(Math.round(toNumber(input.durationWeeks, 3)), 1, 12)
  const eligibleGrades = toEnumList(input.eligibleGrades, GRADE_LEVELS, ['10th', '11th', '12th'])
  const applicationDeadline = toText(input.applicationDeadline, 'Rolling')
  const description = toText(
    input.description,
    'Custom partner program added from counselor workspace.',
  )

  return {
    id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    organization,
    region,
    modality,
    focusAreas: [focusArea],
    targetMajors: ['Any'],
    eligibleGrades,
    durationWeeks,
    averageCostUsd,
    scholarshipAvailability: averageCostUsd <= 1000 ? 'strong' : averageCostUsd <= 2500 ? 'limited' : 'none',
    admissionStyle: ADMISSION_STYLES.includes('moderate') ? 'moderate' : 'open',
    monthlyStartWindow: ['jun', 'jul', 'aug'],
    description,
    outcomes: ['Hands-on project', 'Mentor feedback', 'Application-ready artifact'],
    applicationDeadline,
  }
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'program-match-api',
    checkedAt: new Date().toISOString(),
    uptimeSec: Math.round(process.uptime()),
  })
})

app.get('/api/programs', (req, res) => {
  const search = toText(req.query.search, '').toLowerCase()
  const region = toEnum(req.query.region, REGIONS, '')
  const modality = toEnum(req.query.modality, MODALITIES, '')

  const filtered = runtimePrograms.filter((program) => {
    if (search) {
      const text = `${program.name} ${program.organization} ${program.description}`.toLowerCase()
      if (!text.includes(search)) {
        return false
      }
    }
    if (region && program.region !== region) {
      return false
    }
    if (modality && program.modality !== modality) {
      return false
    }
    return true
  })

  res.json({
    count: filtered.length,
    total: runtimePrograms.length,
    programs: filtered,
  })
})

app.post('/api/programs', (req, res) => {
  const payload = (req.body ?? {}) as CreateProgramInput
  const created = makeProgramFromInput(payload)
  runtimePrograms.unshift(created)

  res.status(201).json({
    message: `Program "${created.name}" created successfully.`,
    program: created,
    totalPrograms: runtimePrograms.length,
  })
})

app.post('/api/reset', (_req, res) => {
  runtimePrograms.splice(0, runtimePrograms.length, ...PRECOLLEGE_PROGRAMS)
  runHistory.splice(0, runHistory.length)

  res.json({
    message: 'Program catalog and session history reset to defaults.',
    totalPrograms: runtimePrograms.length,
  })
})

app.post('/api/match', (req, res) => {
  const body = (req.body ?? {}) as MatchRequestBody
  const profile = normalizeProfile(body.profile)
  const options = body.options ?? {}

  const minimumScore = clamp(Math.round(toNumber(options.minimumScore, 0)), 0, 100)
  const limit = clamp(Math.round(toNumber(options.limit, 24)), 1, 40)
  const search = toText(options.search, '').toLowerCase()

  let matches = matchPrograms(profile, runtimePrograms)
  if (search) {
    matches = matches.filter((item) => {
      const text = `${item.program.name} ${item.program.organization} ${item.program.description}`.toLowerCase()
      return text.includes(search)
    })
  }

  matches = matches.filter((item) => item.score >= minimumScore).slice(0, limit)

  const topRecommendation = matches[0]
  const generatedAt = new Date().toISOString()
  const counselorSummary = buildCounselorSummary(profile, topRecommendation)
  const actionPlan = buildActionPlan(profile, topRecommendation)

  runHistory.unshift({
    id: `run-${Date.now().toString(36)}`,
    createdAt: generatedAt,
    studentName: profile.studentName || 'Student',
    topProgram: topRecommendation?.program.name ?? 'No match',
    topScore: topRecommendation?.score ?? 0,
    topTier: topRecommendation?.fitTier ?? 'exploratory',
    confidence: topRecommendation?.confidence ?? 0,
    returnedMatches: matches.length,
  })

  if (runHistory.length > 24) {
    runHistory.length = 24
  }

  res.json({
    generatedAt,
    profile,
    matches,
    topRecommendation: topRecommendation ?? null,
    counselorSummary,
    actionPlan,
    stats: {
      catalogSize: runtimePrograms.length,
      returnedMatches: matches.length,
      averageScore: averageScore(matches),
      averageConfidence: averageConfidence(matches),
      fitTierBreakdown: fitTierBreakdown(matches),
    },
  })
})

app.get('/api/sessions', (_req, res) => {
  res.json({
    sessions: runHistory.slice(0, 12),
  })
})

app.use((error: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  void next
  const message = error instanceof Error ? error.message : 'Unknown server error'
  res.status(500).json({
    message,
  })
})

app.listen(PORT, () => {
  console.log(`Program Match API running on http://localhost:${PORT}`)
})
