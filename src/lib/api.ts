import type { FitTier, PreCollegeProgram, ProgramMatch, StudentProfile } from '../types'

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api'

interface ApiErrorShape {
  message?: string
}

interface MatchOptions {
  minimumScore?: number
  search?: string
  limit?: number
}

export interface MatchRunSummary {
  id: string
  createdAt: string
  studentName: string
  topProgram: string
  topScore: number
  topTier: FitTier
  confidence: number
  returnedMatches: number
}

export interface MatchApiResponse {
  generatedAt: string
  profile: StudentProfile
  matches: ProgramMatch[]
  topRecommendation: ProgramMatch | null
  counselorSummary: string
  actionPlan: string[]
  stats: {
    catalogSize: number
    returnedMatches: number
    averageScore: number
    averageConfidence: number
    fitTierBreakdown: Record<FitTier, number>
  }
}

export interface HealthResponse {
  ok: boolean
  service: string
  checkedAt: string
  uptimeSec: number
}

interface ProgramsResponse {
  count: number
  total: number
  programs: PreCollegeProgram[]
}

interface CreateProgramInput {
  name: string
  organization: string
  focusArea: string
  modality: string
  region: string
  averageCostUsd: number
  durationWeeks: number
  eligibleGrades: string[]
  applicationDeadline: string
  description: string
}

interface CreateProgramResponse {
  message: string
  program: PreCollegeProgram
  totalPrograms: number
}

interface SessionResponse {
  sessions: MatchRunSummary[]
}

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  })

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`
    try {
      const payload = (await response.json()) as ApiErrorShape
      if (payload.message) {
        message = payload.message
      }
    } catch {
      // Ignore JSON parsing failure and keep default message.
    }
    throw new Error(message)
  }

  return (await response.json()) as T
}

export const fetchHealth = async (): Promise<HealthResponse> => request<HealthResponse>('/health')

export const fetchPrograms = async (): Promise<ProgramsResponse> => request<ProgramsResponse>('/programs')

export const runMatch = async (
  profile: StudentProfile,
  options?: MatchOptions,
): Promise<MatchApiResponse> =>
  request<MatchApiResponse>('/match', {
    method: 'POST',
    body: JSON.stringify({ profile, options }),
  })

export const createProgram = async (
  payload: CreateProgramInput,
): Promise<CreateProgramResponse> =>
  request<CreateProgramResponse>('/programs', {
    method: 'POST',
    body: JSON.stringify(payload),
  })

export const fetchSessions = async (): Promise<SessionResponse> =>
  request<SessionResponse>('/sessions')

export const resetApiData = async (): Promise<{ message: string; totalPrograms: number }> =>
  request<{ message: string; totalPrograms: number }>('/reset', {
    method: 'POST',
    body: JSON.stringify({}),
  })
