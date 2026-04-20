import type {
  AdmissionStyle,
  FitTier,
  FocusArea,
  MatchBreakdown,
  PreCollegeProgram,
  ProgramMatch,
  ProgramModality,
  Region,
  StudentProfile,
} from '../types'

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

const average = (values: number[]): number => {
  if (values.length === 0) {
    return 0
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

const intersectionRatio = <T>(left: T[], right: T[]): number => {
  if (left.length === 0 || right.length === 0) {
    return 0
  }
  const rightSet = new Set(right)
  const overlap = left.filter((item) => rightSet.has(item))
  return overlap.length / Math.max(left.length, right.length)
}

const MAJOR_STOP_WORDS = new Set([
  'and',
  'the',
  'of',
  'for',
  'to',
  'in',
  'studies',
  'study',
  'science',
])

const normalizeText = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const tokenize = (value: string): string[] =>
  normalizeText(value)
    .split(' ')
    .map((token) => token.trim())
    .filter((token) => token.length > 1 && !MAJOR_STOP_WORDS.has(token))

const tokenSimilarity = (left: string, right: string): number => {
  const leftTokens = tokenize(left)
  const rightTokens = tokenize(right)

  if (leftTokens.length === 0 || rightTokens.length === 0) {
    return 0
  }

  const leftSet = new Set(leftTokens)
  const rightSet = new Set(rightTokens)

  const overlapCount = [...leftSet].filter((token) => rightSet.has(token)).length
  const jaccard = overlapCount / new Set([...leftTokens, ...rightTokens]).size

  const leftText = normalizeText(left)
  const rightText = normalizeText(right)
  const inclusionBoost =
    leftText.includes(rightText) || rightText.includes(leftText)
      ? 0.22
      : 0

  return clamp(jaccard + inclusionBoost, 0, 1)
}

const majorAlignmentScore = (
  profile: StudentProfile,
  program: PreCollegeProgram,
): number => {
  const desiredMajors = profile.targetMajors

  if (desiredMajors.length === 0) {
    return program.targetMajors.some((major) => normalizeText(major) === 'any')
      ? 0.85
      : 0.68
  }

  if (program.targetMajors.some((major) => normalizeText(major) === 'any')) {
    return 0.82
  }

  const bestPairScore = desiredMajors.reduce((best, desiredMajor) => {
    const bestForDesired = program.targetMajors.reduce((candidateBest, targetMajor) => {
      const score = tokenSimilarity(desiredMajor, targetMajor)
      return Math.max(candidateBest, score)
    }, 0)

    return Math.max(best, bestForDesired)
  }, 0)

  return clamp(bestPairScore, 0.18, 1)
}

const scholarshipScore = (
  preference: boolean,
  availability: PreCollegeProgram['scholarshipAvailability'],
): number => {
  if (!preference) {
    return availability === 'none' ? 0.82 : 1
  }

  if (availability === 'strong') {
    return 1
  }
  if (availability === 'limited') {
    return 0.72
  }
  return 0.22
}

const costScore = (budgetUsd: number, averageCostUsd: number): number => {
  if (budgetUsd <= 0) {
    return averageCostUsd <= 1200 ? 0.8 : 0.16
  }

  if (averageCostUsd <= budgetUsd) {
    return 1
  }

  const overageRatio = (averageCostUsd - budgetUsd) / Math.max(800, budgetUsd)
  return clamp(1 - overageRatio * 0.92, 0.08, 0.94)
}

const admissionDifficulty: Record<AdmissionStyle, { expectedGpa: number }> = {
  open: { expectedGpa: 2.4 },
  moderate: { expectedGpa: 3.0 },
  selective: { expectedGpa: 3.45 },
  'highly-selective': { expectedGpa: 3.78 },
}

const competitivenessScore = (gpa: number, style: AdmissionStyle): number => {
  const { expectedGpa } = admissionDifficulty[style]
  const delta = gpa - expectedGpa

  if (delta >= 0) {
    return clamp(0.74 + delta * 0.33, 0.74, 1)
  }

  return clamp(0.74 + delta * 0.56, 0.15, 0.74)
}

const gradeScore = (profile: StudentProfile, program: PreCollegeProgram): number =>
  program.eligibleGrades.includes(profile.grade) ? 1 : 0.15

const logisticsScore = (profile: StudentProfile, program: PreCollegeProgram): number => {
  const region =
    profile.interestedRegions.length === 0
      ? 0.72
      : profile.interestedRegions.includes(program.region)
        ? 1
        : 0.34

  const modality =
    profile.preferredModalities.length === 0
      ? 0.72
      : profile.preferredModalities.includes(program.modality)
        ? 1
        : 0.42

  const month =
    profile.availabilityMonths.length === 0
      ? 0.7
      : clamp(intersectionRatio(profile.availabilityMonths, program.monthlyStartWindow), 0.08, 1)

  return clamp(region * 0.36 + modality * 0.34 + month * 0.3, 0, 1)
}

const academicsScore = (profile: StudentProfile, program: PreCollegeProgram): number => {
  const major = majorAlignmentScore(profile, program)
  return clamp(major * 0.65 + gradeScore(profile, program) * 0.35, 0, 1)
}

const interestsScore = (profile: StudentProfile, program: PreCollegeProgram): number => {
  if (profile.interests.length === 0) {
    return 0.66
  }

  const overlap = intersectionRatio(profile.interests, program.focusAreas)
  return clamp(overlap, 0.1, 1)
}

const goalSignals: Record<
  StudentProfile['goal'],
  { focus: FocusArea[]; outcomeKeywords: string[] }
> = {
  explore: {
    focus: ['computer-science', 'engineering', 'research', 'business', 'humanities'],
    outcomeKeywords: ['workshop', 'certificate', 'mentor', 'exposure', 'coursework'],
  },
  'college-app-boost': {
    focus: ['research', 'computer-science', 'engineering', 'policy-law'],
    outcomeKeywords: ['recommendation', 'portfolio', 'project', 'feedback', 'college'],
  },
  'portfolio-project': {
    focus: ['arts-design', 'computer-science', 'engineering', 'business'],
    outcomeKeywords: ['prototype', 'capstone', 'artifact', 'demo', 'project', 'pitch'],
  },
  'research-path': {
    focus: ['research', 'medicine', 'engineering', 'computer-science'],
    outcomeKeywords: ['research', 'lab', 'poster', 'methods', 'analysis'],
  },
}

const goalAlignmentScore = (profile: StudentProfile, program: PreCollegeProgram): number => {
  const goalSignal = goalSignals[profile.goal]
  const focusScore = intersectionRatio(goalSignal.focus, program.focusAreas)

  const text = `${program.description} ${program.outcomes.join(' ')}`.toLowerCase()
  const keywordHits = goalSignal.outcomeKeywords.filter((keyword) => text.includes(keyword)).length
  const keywordScore = clamp(keywordHits / Math.min(4, goalSignal.outcomeKeywords.length), 0, 1)

  const admissionPreference =
    profile.goal === 'college-app-boost'
      ? program.admissionStyle === 'selective' || program.admissionStyle === 'highly-selective'
        ? 1
        : 0.68
      : profile.goal === 'explore'
        ? program.admissionStyle === 'open' || program.admissionStyle === 'moderate'
          ? 1
          : 0.75
        : 0.85

  return clamp(focusScore * 0.46 + keywordScore * 0.34 + admissionPreference * 0.2, 0.12, 1)
}

const budgetAndAidScore = (profile: StudentProfile, program: PreCollegeProgram): number =>
  clamp(
    costScore(profile.budgetUsd, program.averageCostUsd) * 0.72 +
      scholarshipScore(profile.needsFinancialAid, program.scholarshipAvailability) * 0.28,
    0,
    1,
  )

const toBreakdown = (
  profile: StudentProfile,
  program: PreCollegeProgram,
): MatchBreakdown => ({
  academics: academicsScore(profile, program),
  budget: budgetAndAidScore(profile, program),
  interests: interestsScore(profile, program),
  logistics: logisticsScore(profile, program),
  competitiveness: competitivenessScore(profile.gpa, program.admissionStyle),
  goalAlignment: goalAlignmentScore(profile, program),
})

const GOAL_WEIGHTS: Record<
  StudentProfile['goal'],
  {
    academics: number
    budget: number
    interests: number
    logistics: number
    competitiveness: number
    goalAlignment: number
  }
> = {
  explore: {
    academics: 0.2,
    budget: 0.19,
    interests: 0.2,
    logistics: 0.18,
    competitiveness: 0.09,
    goalAlignment: 0.14,
  },
  'college-app-boost': {
    academics: 0.26,
    budget: 0.18,
    interests: 0.19,
    logistics: 0.12,
    competitiveness: 0.17,
    goalAlignment: 0.08,
  },
  'portfolio-project': {
    academics: 0.2,
    budget: 0.18,
    interests: 0.24,
    logistics: 0.14,
    competitiveness: 0.09,
    goalAlignment: 0.15,
  },
  'research-path': {
    academics: 0.25,
    budget: 0.16,
    interests: 0.2,
    logistics: 0.12,
    competitiveness: 0.14,
    goalAlignment: 0.13,
  },
}

const weightedScore = (
  profile: StudentProfile,
  breakdown: MatchBreakdown,
): number => {
  const weights = GOAL_WEIGHTS[profile.goal]

  return Math.round(
    (breakdown.academics * weights.academics +
      breakdown.budget * weights.budget +
      breakdown.interests * weights.interests +
      breakdown.logistics * weights.logistics +
      breakdown.competitiveness * weights.competitiveness +
      breakdown.goalAlignment * weights.goalAlignment) *
      100,
  )
}

const confidenceScore = (breakdown: MatchBreakdown): number => {
  const values = [
    breakdown.academics,
    breakdown.budget,
    breakdown.interests,
    breakdown.logistics,
    breakdown.competitiveness,
    breakdown.goalAlignment,
  ]

  const mean = average(values)
  const spread = Math.max(...values) - Math.min(...values)
  const consistency = 1 - spread

  return Math.round(clamp(mean * 0.72 + consistency * 0.28, 0, 1) * 100)
}

const fitTier = (score: number, breakdown: MatchBreakdown): FitTier => {
  if (score >= 86 && breakdown.competitiveness >= 0.62) {
    return 'best-fit'
  }
  if (score >= 74 && breakdown.competitiveness >= 0.45) {
    return 'target'
  }
  if (score >= 60) {
    return 'stretch'
  }
  return 'exploratory'
}

const topFocusLabel: Record<FocusArea, string> = {
  engineering: 'engineering',
  'computer-science': 'computer science',
  business: 'business',
  medicine: 'medicine',
  humanities: 'humanities',
  'arts-design': 'arts and design',
  'policy-law': 'policy and law',
  research: 'research',
}

const regionLabel: Record<Region, string> = {
  northeast: 'Northeast US',
  midwest: 'Midwest US',
  south: 'South US',
  west: 'West US',
  international: 'International',
  'remote-only': 'Remote only',
}

const modalityLabel: Record<ProgramModality, string> = {
  'in-person': 'in-person',
  online: 'online',
  hybrid: 'hybrid',
}

const goalReasonLabel: Record<StudentProfile['goal'], string> = {
  explore: 'broad exploration across likely majors',
  'college-app-boost': 'stronger college application positioning',
  'portfolio-project': 'building tangible portfolio outcomes',
  'research-path': 'testing a research-focused path',
}

const buildReasons = (
  profile: StudentProfile,
  program: PreCollegeProgram,
  breakdown: MatchBreakdown,
): string[] => {
  const reasons: string[] = []

  const sharedInterests = profile.interests.filter((interest) =>
    program.focusAreas.includes(interest),
  )
  if (sharedInterests.length > 0) {
    reasons.push(
      `Strong interest overlap in ${sharedInterests
        .map((area) => topFocusLabel[area])
        .join(', ')}.`,
    )
  }

  if (breakdown.academics >= 0.75) {
    reasons.push('Academic alignment is strong for your grade and intended major direction.')
  }

  if (breakdown.goalAlignment >= 0.7) {
    reasons.push(`Program outcomes map well to your goal of ${goalReasonLabel[profile.goal]}.`)
  }

  if (breakdown.budget >= 0.74) {
    reasons.push('Cost and scholarship profile are realistic for your current budget assumptions.')
  }

  if (profile.preferredModalities.includes(program.modality)) {
    reasons.push(`Delivery mode matches your preference (${modalityLabel[program.modality]}).`)
  }

  if (profile.interestedRegions.includes(program.region)) {
    reasons.push(`Located in your preferred region (${regionLabel[program.region]}).`)
  }

  const monthOverlap = intersectionRatio(profile.availabilityMonths, program.monthlyStartWindow)
  if (monthOverlap > 0) {
    reasons.push(`Timeline aligns with your selected availability (${program.monthlyStartWindow.join(', ').toUpperCase()}).`)
  }

  if (reasons.length < 3) {
    if (breakdown.competitiveness > 0.68) {
      reasons.push('Your current GPA appears competitive for this admissions profile.')
    } else {
      reasons.push('Useful strategic option to expand your shortlist while maintaining fit.')
    }
  }

  return reasons.slice(0, 4)
}

const buildCautions = (
  profile: StudentProfile,
  program: PreCollegeProgram,
  breakdown: MatchBreakdown,
): string[] => {
  const cautions: string[] = []

  if (!program.eligibleGrades.includes(profile.grade)) {
    cautions.push('Grade eligibility may require special approval or waiting one cycle.')
  }

  if (program.averageCostUsd > profile.budgetUsd) {
    cautions.push(
      `Estimated cost exceeds budget by about $${Math.round(
        program.averageCostUsd - profile.budgetUsd,
      ).toLocaleString()}.`,
    )
  }

  if (profile.needsFinancialAid && program.scholarshipAvailability === 'none') {
    cautions.push('No listed scholarships; external funding strategy is needed.')
  }

  if (breakdown.logistics < 0.45) {
    cautions.push('Location, modality, or timing may require trade-offs from current preferences.')
  }

  if (breakdown.competitiveness < 0.45 && program.admissionStyle !== 'open') {
    cautions.push('Admission is competitive relative to your current profile metrics.')
  }

  if (breakdown.goalAlignment < 0.5) {
    cautions.push('Program outcomes are less aligned with your stated near-term goal.')
  }

  return cautions.slice(0, 3)
}

export const matchPrograms = (
  profile: StudentProfile,
  programs: PreCollegeProgram[],
): ProgramMatch[] => {
  const scored = programs.map((program) => {
    const breakdown = toBreakdown(profile, program)
    const score = weightedScore(profile, breakdown)

    return {
      program,
      score,
      confidence: confidenceScore(breakdown),
      fitTier: fitTier(score, breakdown),
      reasons: buildReasons(profile, program, breakdown),
      cautions: buildCautions(profile, program, breakdown),
      breakdown,
    }
  })

  return scored.sort((left, right) => {
    if (right.score !== left.score) {
      return right.score - left.score
    }
    if (right.confidence !== left.confidence) {
      return right.confidence - left.confidence
    }
    return left.program.averageCostUsd - right.program.averageCostUsd
  })
}

export const sampleProfile = (): StudentProfile => ({
  studentName: 'Deep',
  grade: '11th',
  gpa: 3.72,
  budgetUsd: 2500,
  interestedRegions: ['west', 'northeast', 'remote-only'],
  preferredModalities: ['hybrid', 'online'],
  interests: ['computer-science', 'engineering', 'research'],
  targetMajors: ['Computer Science', 'Data Science'],
  availabilityMonths: ['jun', 'jul'],
  goal: 'college-app-boost',
  needsFinancialAid: true,
})
