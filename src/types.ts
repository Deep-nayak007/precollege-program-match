export type GradeLevel =
  | '8th'
  | '9th'
  | '10th'
  | '11th'
  | '12th'
  | 'gap-year'

export type ProgramModality = 'in-person' | 'online' | 'hybrid'

export type Region =
  | 'northeast'
  | 'midwest'
  | 'south'
  | 'west'
  | 'international'
  | 'remote-only'

export type FocusArea =
  | 'engineering'
  | 'computer-science'
  | 'business'
  | 'medicine'
  | 'humanities'
  | 'arts-design'
  | 'policy-law'
  | 'research'

export type AdmissionStyle = 'open' | 'moderate' | 'selective' | 'highly-selective'

export interface PreCollegeProgram {
  id: string
  name: string
  organization: string
  region: Region
  modality: ProgramModality
  focusAreas: FocusArea[]
  targetMajors: string[]
  eligibleGrades: GradeLevel[]
  durationWeeks: number
  averageCostUsd: number
  scholarshipAvailability: 'none' | 'limited' | 'strong'
  admissionStyle: AdmissionStyle
  monthlyStartWindow: Array<'jun' | 'jul' | 'aug'>
  description: string
  outcomes: string[]
  applicationDeadline: string
}

export interface StudentProfile {
  studentName: string
  grade: GradeLevel
  gpa: number
  budgetUsd: number
  interestedRegions: Region[]
  preferredModalities: ProgramModality[]
  interests: FocusArea[]
  targetMajors: string[]
  availabilityMonths: Array<'jun' | 'jul' | 'aug'>
  goal: 'explore' | 'college-app-boost' | 'portfolio-project' | 'research-path'
  needsFinancialAid: boolean
}

export interface MatchBreakdown {
  academics: number
  budget: number
  interests: number
  logistics: number
  competitiveness: number
  goalAlignment: number
}

export type FitTier = 'best-fit' | 'target' | 'stretch' | 'exploratory'

export interface ProgramMatch {
  program: PreCollegeProgram
  score: number
  confidence: number
  fitTier: FitTier
  reasons: string[]
  cautions: string[]
  breakdown: MatchBreakdown
}
