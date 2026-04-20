import { startTransition, useDeferredValue, useEffect, useMemo, useState } from 'react'
import {
  createProgram,
  fetchHealth,
  fetchPrograms,
  fetchSessions,
  resetApiData,
  runMatch,
  type MatchApiResponse,
  type MatchRunSummary,
} from './lib/api'
import { sampleProfile } from './lib/matcher'
import type {
  FitTier,
  FocusArea,
  GradeLevel,
  PreCollegeProgram,
  ProgramMatch,
  ProgramModality,
  Region,
  StudentProfile,
} from './types'

const PROFILE_STORAGE_KEY = 'vantion-precollege-studio-profile-v3'

const focusOptions: FocusArea[] = [
  'computer-science',
  'engineering',
  'research',
  'business',
  'medicine',
  'policy-law',
  'humanities',
  'arts-design',
]

const gradeOptions: GradeLevel[] = ['8th', '9th', '10th', '11th', '12th', 'gap-year']

const regionOptions: Region[] = [
  'west',
  'northeast',
  'south',
  'midwest',
  'international',
  'remote-only',
]

const modalityOptions: ProgramModality[] = ['in-person', 'hybrid', 'online']
const monthOptions: Array<'jun' | 'jul' | 'aug'> = ['jun', 'jul', 'aug']

const focusLabel: Record<FocusArea, string> = {
  'computer-science': 'Computer Science',
  engineering: 'Engineering',
  research: 'Research',
  business: 'Business',
  medicine: 'Medicine',
  'policy-law': 'Policy / Law',
  humanities: 'Humanities',
  'arts-design': 'Arts / Design',
}

const regionLabel: Record<Region, string> = {
  west: 'West',
  northeast: 'Northeast',
  south: 'South',
  midwest: 'Midwest',
  international: 'International',
  'remote-only': 'Remote-friendly',
}

const modalityLabel: Record<ProgramModality, string> = {
  'in-person': 'In-person',
  hybrid: 'Hybrid',
  online: 'Online',
}

const fitTierLabel: Record<FitTier, string> = {
  'best-fit': 'Best Fit',
  target: 'Target',
  stretch: 'Stretch',
  exploratory: 'Exploratory',
}

interface UiStatus {
  tone: 'info' | 'success' | 'error'
  message: string
}

interface CustomProgramDraft {
  name: string
  organization: string
  focusArea: FocusArea
  modality: ProgramModality
  region: Region
  averageCostUsd: number
  durationWeeks: number
  eligibleGrades: GradeLevel[]
  applicationDeadline: string
  description: string
}

type SortMode = 'score' | 'confidence' | 'affordable' | 'duration'

const createDraftProgram = (): CustomProgramDraft => ({
  name: '',
  organization: '',
  focusArea: 'computer-science',
  modality: 'hybrid',
  region: 'remote-only',
  averageCostUsd: 1200,
  durationWeeks: 3,
  eligibleGrades: ['10th', '11th', '12th'],
  applicationDeadline: 'Rolling',
  description: '',
})

const toggleSelection = <T,>(items: T[], value: T): T[] =>
  items.includes(value) ? items.filter((item) => item !== value) : [...items, value]

const clampNumber = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

const formatUsd = (amount: number): string =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(
    amount,
  )

const formatDateTime = (value: string | null): string => {
  if (!value) {
    return 'Not run yet'
  }
  return new Date(value).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

const loadPersistedProfile = (): StudentProfile => {
  if (typeof window === 'undefined') {
    return sampleProfile()
  }

  const saved = window.localStorage.getItem(PROFILE_STORAGE_KEY)
  if (!saved) {
    return sampleProfile()
  }

  try {
    return JSON.parse(saved) as StudentProfile
  } catch {
    return sampleProfile()
  }
}

function App() {
  const [profile, setProfile] = useState<StudentProfile>(loadPersistedProfile)
  const [draftProgram, setDraftProgram] = useState<CustomProgramDraft>(createDraftProgram)
  const [search, setSearch] = useState('')
  const [minimumScore, setMinimumScore] = useState(55)
  const [maximumCost, setMaximumCost] = useState(7000)
  const [sortMode, setSortMode] = useState<SortMode>('score')
  const [tierFilter, setTierFilter] = useState<FitTier[]>([])
  const [matches, setMatches] = useState<ProgramMatch[]>([])
  const [compareIds, setCompareIds] = useState<string[]>([])
  const [status, setStatus] = useState<UiStatus>({
    tone: 'info',
    message: 'Connecting to backend and loading your counselor workspace...',
  })
  const [counselorSummary, setCounselorSummary] = useState(
    'Run matching to generate an AI counselor summary.',
  )
  const [actionPlan, setActionPlan] = useState<string[]>([])
  const [lastRunAt, setLastRunAt] = useState<string | null>(null)
  const [programCatalogSize, setProgramCatalogSize] = useState(0)
  const [runHistory, setRunHistory] = useState<MatchRunSummary[]>([])
  const [lastStats, setLastStats] = useState<MatchApiResponse['stats'] | null>(null)
  const [apiOnline, setApiOnline] = useState(false)
  const [loading, setLoading] = useState(true)
  const [runningMatch, setRunningMatch] = useState(false)
  const [addingProgram, setAddingProgram] = useState(false)
  const [resettingCatalog, setResettingCatalog] = useState(false)

  useEffect(() => {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile))
  }, [profile])

  const deferredSearch = useDeferredValue(search)

  const filteredMatches = useMemo(() => {
    const term = deferredSearch.trim().toLowerCase()

    return matches.filter((match) => {
      if (match.score < minimumScore) {
        return false
      }
      if (match.program.averageCostUsd > maximumCost) {
        return false
      }
      if (tierFilter.length > 0 && !tierFilter.includes(match.fitTier)) {
        return false
      }
      if (!term) {
        return true
      }

      const text = `${match.program.name} ${match.program.organization} ${match.program.description}`.toLowerCase()
      return text.includes(term)
    })
  }, [deferredSearch, matches, maximumCost, minimumScore, tierFilter])

  const rankedMatches = useMemo(() => {
    const sorted = [...filteredMatches]

    if (sortMode === 'confidence') {
      sorted.sort((left, right) => right.confidence - left.confidence)
      return sorted
    }

    if (sortMode === 'affordable') {
      sorted.sort((left, right) => left.program.averageCostUsd - right.program.averageCostUsd)
      return sorted
    }

    if (sortMode === 'duration') {
      sorted.sort((left, right) => left.program.durationWeeks - right.program.durationWeeks)
      return sorted
    }

    sorted.sort((left, right) => right.score - left.score)
    return sorted
  }, [filteredMatches, sortMode])

  const topRecommendation = rankedMatches[0]

  const comparedPrograms = useMemo(
    () => rankedMatches.filter((match) => compareIds.includes(match.program.id)),
    [compareIds, rankedMatches],
  )

  const readinessSignals = useMemo(() => {
    const signals: string[] = []

    if (profile.interests.length < 2) {
      signals.push('Add at least two interests to improve ranking precision.')
    }

    if (profile.targetMajors.length === 0) {
      signals.push('Target majors are empty, so recommendations stay broad.')
    }

    if (profile.availabilityMonths.length === 0) {
      signals.push('No availability window selected; timeline fit may be less accurate.')
    }

    if (profile.preferredModalities.length === 0) {
      signals.push('No modality preference selected; online/in-person fit is less specific.')
    }

    return signals
  }, [profile])

  const setUiStatus = (message: string, tone: UiStatus['tone']) => {
    setStatus({ message, tone })
  }

  const refreshMeta = async () => {
    const [health, programs, sessions] = await Promise.all([
      fetchHealth(),
      fetchPrograms(),
      fetchSessions(),
    ])

    setApiOnline(health.ok)
    setProgramCatalogSize(programs.total)
    setRunHistory(sessions.sessions)
  }

  const executeMatch = async (profileInput: StudentProfile) => {
    setRunningMatch(true)
    try {
      const response = await runMatch(profileInput, { minimumScore: 0, limit: 30 })
      setMatches(response.matches)
      setCounselorSummary(response.counselorSummary)
      setActionPlan(response.actionPlan)
      setLastRunAt(response.generatedAt)
      setProgramCatalogSize(response.stats.catalogSize)
      setLastStats(response.stats)
      setApiOnline(true)

      startTransition(() => {
        setCompareIds((previous) =>
          previous.filter((id) => response.matches.some((match) => match.program.id === id)),
        )
      })

      const sessionResponse = await fetchSessions()
      setRunHistory(sessionResponse.sessions)

      setUiStatus(
        `Match complete. ${response.stats.returnedMatches} programs returned, average score ${response.stats.averageScore}%, average confidence ${response.stats.averageConfidence}%.`,
        'success',
      )
    } catch (error) {
      setApiOnline(false)
      setUiStatus(
        `Match API failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        'error',
      )
    } finally {
      setRunningMatch(false)
    }
  }

  useEffect(() => {
    const bootstrap = async () => {
      setLoading(true)
      try {
        await refreshMeta()
        await executeMatch(profile)
      } catch (error) {
        setApiOnline(false)
        setUiStatus(
          `Could not initialize workspace: ${error instanceof Error ? error.message : 'Unknown error'}`,
          'error',
        )
      } finally {
        setLoading(false)
      }
    }

    void bootstrap()
    // We intentionally bootstrap once and then use explicit actions for re-runs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const updateProfile = <K extends keyof StudentProfile>(key: K, value: StudentProfile[K]) =>
    setProfile((previous) => ({
      ...previous,
      [key]: value,
    }))

  const updateTargetMajors = (value: string) => {
    const parsed = value
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
    updateProfile('targetMajors', parsed)
  }

  const updateDraft = <K extends keyof CustomProgramDraft>(key: K, value: CustomProgramDraft[K]) =>
    setDraftProgram((previous) => ({
      ...previous,
      [key]: value,
    }))

  const toggleDraftGrade = (grade: GradeLevel) => {
    updateDraft('eligibleGrades', toggleSelection(draftProgram.eligibleGrades, grade))
  }

  const toggleTierFilter = (tier: FitTier) => {
    setTierFilter((previous) => toggleSelection(previous, tier))
  }

  const rerunMatch = () => {
    void executeMatch(profile)
  }

  const resetProfile = () => {
    const next = sampleProfile()
    setProfile(next)
    setSearch('')
    setMinimumScore(55)
    setMaximumCost(7000)
    setTierFilter([])
    setCompareIds([])
    setUiStatus('Profile reset to sample student. Running fresh match now...', 'info')
    void executeMatch(next)
  }

  const toggleCompare = (program: PreCollegeProgram) => {
    setCompareIds((previous) => {
      if (previous.includes(program.id)) {
        return previous.filter((id) => id !== program.id)
      }
      if (previous.length >= 3) {
        setUiStatus('Compare supports up to 3 programs at once.', 'info')
        return previous
      }
      return [...previous, program.id]
    })
  }

  const copySummary = async () => {
    const brief = [
      `Student: ${profile.studentName || 'N/A'} (${profile.grade})`,
      `Goal: ${profile.goal}`,
      `Top recommendation: ${topRecommendation ? `${topRecommendation.program.name} (${topRecommendation.score}% | ${fitTierLabel[topRecommendation.fitTier]})` : 'N/A'}`,
      `Counselor summary: ${counselorSummary}`,
      ...actionPlan.map((step, index) => `Next step ${index + 1}: ${step}`),
    ].join('\n')

    try {
      await navigator.clipboard.writeText(brief)
      setUiStatus('Demo brief copied to clipboard.', 'success')
    } catch {
      setUiStatus('Clipboard is unavailable in this browser.', 'error')
    }
  }

  const submitCustomProgram = async () => {
    if (!draftProgram.name.trim() || !draftProgram.organization.trim()) {
      setUiStatus('Program name and organization are required.', 'error')
      return
    }
    if (draftProgram.eligibleGrades.length === 0) {
      setUiStatus('Select at least one eligible grade.', 'error')
      return
    }

    setAddingProgram(true)
    try {
      const response = await createProgram({
        name: draftProgram.name,
        organization: draftProgram.organization,
        focusArea: draftProgram.focusArea,
        modality: draftProgram.modality,
        region: draftProgram.region,
        averageCostUsd: clampNumber(Math.round(draftProgram.averageCostUsd), 0, 50000),
        durationWeeks: clampNumber(Math.round(draftProgram.durationWeeks), 1, 12),
        eligibleGrades: draftProgram.eligibleGrades,
        applicationDeadline: draftProgram.applicationDeadline,
        description: draftProgram.description,
      })

      setUiStatus(response.message, 'success')
      setDraftProgram(createDraftProgram())
      await refreshMeta()
      await executeMatch(profile)
    } catch (error) {
      setUiStatus(
        `Could not add program: ${error instanceof Error ? error.message : 'Unknown error'}`,
        'error',
      )
    } finally {
      setAddingProgram(false)
    }
  }

  const resetCatalog = async () => {
    setResettingCatalog(true)
    try {
      const response = await resetApiData()
      setUiStatus(response.message, 'success')
      await refreshMeta()
      await executeMatch(profile)
    } catch (error) {
      setUiStatus(
        `Catalog reset failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        'error',
      )
    } finally {
      setResettingCatalog(false)
    }
  }

  if (loading) {
    return (
      <main className="shell">
        <section className="loading-card">
          <h1>Pathforge Counselor Studio</h1>
          <p>Booting UI + API workspace...</p>
        </section>
      </main>
    )
  }

  return (
    <main className="shell">
      <header className="hero">
        <div className="hero-copy">
          <p className="eyebrow">Walnutech Demo Stack | AI Counselor Match Engine</p>
          <h1>Pathforge Counselor Studio</h1>
          <p>
            End-to-end pre-college matching with goal-aware scoring, confidence tiers, API-backed
            program ingestion, and counselor-ready action plans.
          </p>
        </div>

        <div className="hero-actions">
          <button type="button" className="btn-primary" onClick={rerunMatch} disabled={runningMatch}>
            {runningMatch ? 'Running match...' : 'Run Match API'}
          </button>
          <button type="button" className="btn-secondary" onClick={copySummary}>
            Copy Brief
          </button>
          <button type="button" className="btn-ghost" onClick={resetProfile}>
            Reset Profile
          </button>
        </div>
      </header>

      <section className="kpi-grid">
        <article className="kpi-card">
          <span>API Status</span>
          <strong>{apiOnline ? 'Online' : 'Offline'}</strong>
        </article>
        <article className="kpi-card">
          <span>Catalog Size</span>
          <strong>{programCatalogSize}</strong>
        </article>
        <article className="kpi-card">
          <span>Top Fit</span>
          <strong>
            {topRecommendation
              ? `${topRecommendation.score}% (${fitTierLabel[topRecommendation.fitTier]})`
              : 'N/A'}
          </strong>
        </article>
        <article className="kpi-card">
          <span>Top Confidence</span>
          <strong>{topRecommendation ? `${topRecommendation.confidence}%` : 'N/A'}</strong>
        </article>
        <article className="kpi-card">
          <span>Best-Fit Results</span>
          <strong>{lastStats ? lastStats.fitTierBreakdown['best-fit'] : 0}</strong>
        </article>
        <article className="kpi-card">
          <span>Last Run</span>
          <strong>{formatDateTime(lastRunAt)}</strong>
        </article>
      </section>

      <section className="layout">
        <div className="left-stack">
          <section className="card">
            <header className="card-header">
              <h2>Intake Signal Check</h2>
              <p>Small intake improvements make match quality more reliable.</p>
            </header>

            {readinessSignals.length === 0 ? (
              <p className="signal-ok">Intake quality looks strong. You are ready for high-confidence matching.</p>
            ) : (
              <div className="signal-list">
                {readinessSignals.map((signal) => (
                  <p key={signal}>{signal}</p>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <header className="card-header">
              <h2>Student Blueprint</h2>
              <p>Capture student context before generating recommendations.</p>
            </header>

            <div className="form-grid">
              <label>
                Student name
                <input
                  value={profile.studentName}
                  onChange={(event) => updateProfile('studentName', event.target.value)}
                  placeholder="Student name"
                />
              </label>

              <label>
                Grade
                <select
                  value={profile.grade}
                  onChange={(event) => updateProfile('grade', event.target.value as GradeLevel)}
                >
                  {gradeOptions.map((grade) => (
                    <option key={grade} value={grade}>
                      {grade}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                GPA
                <input
                  type="number"
                  min={0}
                  max={4}
                  step={0.01}
                  value={profile.gpa}
                  onChange={(event) =>
                    updateProfile('gpa', clampNumber(Number(event.target.value || 0), 0, 4))
                  }
                />
              </label>

              <label>
                Budget (USD)
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={profile.budgetUsd}
                  onChange={(event) =>
                    updateProfile('budgetUsd', clampNumber(Number(event.target.value || 0), 0, 50000))
                  }
                />
              </label>

              <label>
                Goal
                <select
                  value={profile.goal}
                  onChange={(event) =>
                    updateProfile('goal', event.target.value as StudentProfile['goal'])
                  }
                >
                  <option value="explore">Explore options</option>
                  <option value="college-app-boost">Boost college applications</option>
                  <option value="portfolio-project">Build portfolio projects</option>
                  <option value="research-path">Test research path</option>
                </select>
              </label>

              <label>
                Target majors
                <input
                  value={profile.targetMajors.join(', ')}
                  onChange={(event) => updateTargetMajors(event.target.value)}
                  placeholder="Computer Science, Data Science"
                />
              </label>
            </div>

            <label className="toggle-row">
              <span>Needs financial aid consideration</span>
              <input
                type="checkbox"
                checked={profile.needsFinancialAid}
                onChange={(event) => updateProfile('needsFinancialAid', event.target.checked)}
              />
            </label>

            <div className="chip-section">
              <h3>Interests</h3>
              <div className="chip-wrap">
                {focusOptions.map((focus) => (
                  <button
                    key={focus}
                    type="button"
                    aria-pressed={profile.interests.includes(focus)}
                    className={profile.interests.includes(focus) ? 'chip active' : 'chip'}
                    onClick={() =>
                      updateProfile('interests', toggleSelection(profile.interests, focus))
                    }
                  >
                    {focusLabel[focus]}
                  </button>
                ))}
              </div>
            </div>

            <div className="chip-section">
              <h3>Preferred modalities</h3>
              <div className="chip-wrap">
                {modalityOptions.map((modality) => (
                  <button
                    key={modality}
                    type="button"
                    aria-pressed={profile.preferredModalities.includes(modality)}
                    className={profile.preferredModalities.includes(modality) ? 'chip active' : 'chip'}
                    onClick={() =>
                      updateProfile(
                        'preferredModalities',
                        toggleSelection(profile.preferredModalities, modality),
                      )
                    }
                  >
                    {modalityLabel[modality]}
                  </button>
                ))}
              </div>
            </div>

            <div className="chip-section">
              <h3>Preferred regions</h3>
              <div className="chip-wrap">
                {regionOptions.map((region) => (
                  <button
                    key={region}
                    type="button"
                    aria-pressed={profile.interestedRegions.includes(region)}
                    className={profile.interestedRegions.includes(region) ? 'chip active' : 'chip'}
                    onClick={() =>
                      updateProfile(
                        'interestedRegions',
                        toggleSelection(profile.interestedRegions, region),
                      )
                    }
                  >
                    {regionLabel[region]}
                  </button>
                ))}
              </div>
            </div>

            <div className="chip-section">
              <h3>Availability months</h3>
              <div className="chip-wrap">
                {monthOptions.map((month) => (
                  <button
                    key={month}
                    type="button"
                    aria-pressed={profile.availabilityMonths.includes(month)}
                    className={profile.availabilityMonths.includes(month) ? 'chip active' : 'chip'}
                    onClick={() =>
                      updateProfile(
                        'availabilityMonths',
                        toggleSelection(profile.availabilityMonths, month),
                      )
                    }
                  >
                    {month.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="card">
            <header className="card-header">
              <h2>Program Builder API</h2>
              <p>Add a custom program through backend endpoints to prove end-to-end flow.</p>
            </header>

            <div className="form-grid">
              <label>
                Program name
                <input
                  value={draftProgram.name}
                  onChange={(event) => updateDraft('name', event.target.value)}
                  placeholder="Custom Innovation Lab"
                />
              </label>

              <label>
                Organization
                <input
                  value={draftProgram.organization}
                  onChange={(event) => updateDraft('organization', event.target.value)}
                  placeholder="Partner University"
                />
              </label>

              <label>
                Focus area
                <select
                  value={draftProgram.focusArea}
                  onChange={(event) => updateDraft('focusArea', event.target.value as FocusArea)}
                >
                  {focusOptions.map((focus) => (
                    <option key={focus} value={focus}>
                      {focusLabel[focus]}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Modality
                <select
                  value={draftProgram.modality}
                  onChange={(event) =>
                    updateDraft('modality', event.target.value as ProgramModality)
                  }
                >
                  {modalityOptions.map((modality) => (
                    <option key={modality} value={modality}>
                      {modalityLabel[modality]}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Region
                <select
                  value={draftProgram.region}
                  onChange={(event) => updateDraft('region', event.target.value as Region)}
                >
                  {regionOptions.map((region) => (
                    <option key={region} value={region}>
                      {regionLabel[region]}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Cost (USD)
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={draftProgram.averageCostUsd}
                  onChange={(event) =>
                    updateDraft(
                      'averageCostUsd',
                      clampNumber(Number(event.target.value || 0), 0, 50000),
                    )
                  }
                />
              </label>

              <label>
                Duration (weeks)
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={draftProgram.durationWeeks}
                  onChange={(event) =>
                    updateDraft(
                      'durationWeeks',
                      clampNumber(Number(event.target.value || 1), 1, 12),
                    )
                  }
                />
              </label>

              <label>
                Deadline
                <input
                  value={draftProgram.applicationDeadline}
                  onChange={(event) => updateDraft('applicationDeadline', event.target.value)}
                />
              </label>
            </div>

            <label>
              Description
              <input
                value={draftProgram.description}
                onChange={(event) => updateDraft('description', event.target.value)}
                placeholder="Brief overview of the program experience."
              />
            </label>

            <div className="chip-section">
              <h3>Eligible grades</h3>
              <div className="chip-wrap">
                {gradeOptions.map((grade) => (
                  <button
                    key={grade}
                    type="button"
                    aria-pressed={draftProgram.eligibleGrades.includes(grade)}
                    className={draftProgram.eligibleGrades.includes(grade) ? 'chip active' : 'chip'}
                    onClick={() => toggleDraftGrade(grade)}
                  >
                    {grade}
                  </button>
                ))}
              </div>
            </div>

            <div className="action-row">
              <button
                type="button"
                className="btn-primary"
                onClick={() => void submitCustomProgram()}
                disabled={addingProgram}
              >
                {addingProgram ? 'Adding...' : 'Add Program to API'}
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => void resetCatalog()}
                disabled={resettingCatalog}
              >
                {resettingCatalog ? 'Resetting...' : 'Reset Catalog'}
              </button>
            </div>
          </section>
        </div>

        <div className="right-stack">
          <section className="card">
            <header className="card-header">
              <h2>Matchboard</h2>
              <p>Explainable and goal-aware results from backend scoring logic.</p>
            </header>

            <div className="filter-grid filter-grid-extended">
              <label>
                Search programs
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search by name, org, or description"
                />
              </label>

              <label>
                Sort by
                <select value={sortMode} onChange={(event) => setSortMode(event.target.value as SortMode)}>
                  <option value="score">Overall score</option>
                  <option value="confidence">Confidence</option>
                  <option value="affordable">Lowest cost</option>
                  <option value="duration">Shortest duration</option>
                </select>
              </label>

              <label>
                Minimum score: {minimumScore}%
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={minimumScore}
                  onChange={(event) => setMinimumScore(Number(event.target.value))}
                />
              </label>

              <label>
                Max cost: {formatUsd(maximumCost)}
                <input
                  type="range"
                  min={0}
                  max={12000}
                  step={100}
                  value={maximumCost}
                  onChange={(event) => setMaximumCost(Number(event.target.value))}
                />
              </label>
            </div>

            <div className="chip-section">
              <h3>Fit tier filters</h3>
              <div className="chip-wrap">
                {(Object.keys(fitTierLabel) as FitTier[]).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    aria-pressed={tierFilter.includes(tier)}
                    className={tierFilter.includes(tier) ? 'chip active' : 'chip'}
                    onClick={() => toggleTierFilter(tier)}
                  >
                    {fitTierLabel[tier]}
                  </button>
                ))}
              </div>
            </div>

            {topRecommendation ? (
              <article className="top-pick">
                <p className="top-pill">Top Pick</p>
                <h3>{topRecommendation.program.name}</h3>
                <p>
                  {topRecommendation.program.organization} • {topRecommendation.score}% fit •{' '}
                  {fitTierLabel[topRecommendation.fitTier]} • {topRecommendation.confidence}% confidence
                </p>
              </article>
            ) : (
              <p className="empty-line">No matches meet current filters. Lower score or cost filters.</p>
            )}

            <section className="insight-card">
              <h3>AI Counselor Summary</h3>
              <p>{counselorSummary}</p>
              {actionPlan.length > 0 && (
                <div className="plan-grid">
                  {actionPlan.map((step) => (
                    <span key={step}>{step}</span>
                  ))}
                </div>
              )}
            </section>

            <div className="result-list">
              {rankedMatches.map((match, index) => (
                <article key={match.program.id} className="result-card">
                  <header>
                    <div>
                      <p className="rank-line">Rank #{index + 1}</p>
                      <h3>{match.program.name}</h3>
                      <p>
                        {match.program.organization} • {formatUsd(match.program.averageCostUsd)} •{' '}
                        {match.program.durationWeeks} weeks
                      </p>
                    </div>

                    <div className="result-score-block">
                      <strong>{match.score}%</strong>
                      <span className={`tier-badge tier-${match.fitTier}`}>{fitTierLabel[match.fitTier]}</span>
                      <span className="confidence-pill">{match.confidence}% confidence</span>
                    </div>
                  </header>

                  <div className="metric-grid">
                    <label>
                      Academics
                      <progress max={100} value={Math.round(match.breakdown.academics * 100)} />
                    </label>
                    <label>
                      Budget
                      <progress max={100} value={Math.round(match.breakdown.budget * 100)} />
                    </label>
                    <label>
                      Interests
                      <progress max={100} value={Math.round(match.breakdown.interests * 100)} />
                    </label>
                    <label>
                      Logistics
                      <progress max={100} value={Math.round(match.breakdown.logistics * 100)} />
                    </label>
                    <label>
                      Competitiveness
                      <progress max={100} value={Math.round(match.breakdown.competitiveness * 100)} />
                    </label>
                    <label>
                      Goal alignment
                      <progress max={100} value={Math.round(match.breakdown.goalAlignment * 100)} />
                    </label>
                  </div>

                  <div className="reason-grid">
                    <div>
                      <h4>Why this fits</h4>
                      {match.reasons.map((reason) => (
                        <p key={reason}>{reason}</p>
                      ))}
                    </div>
                    {match.cautions.length > 0 && (
                      <div className="caution">
                        <h4>Watch-outs</h4>
                        {match.cautions.map((warning) => (
                          <p key={warning}>{warning}</p>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    aria-pressed={compareIds.includes(match.program.id)}
                    className={compareIds.includes(match.program.id) ? 'btn-secondary' : 'btn-ghost'}
                    onClick={() => toggleCompare(match.program)}
                  >
                    {compareIds.includes(match.program.id) ? 'Remove from Compare' : 'Add to Compare'}
                  </button>
                </article>
              ))}
            </div>
          </section>

          <section className="card">
            <header className="card-header">
              <h2>Compare Workbench</h2>
              <p>Side-by-side shortlist for counselor discussion.</p>
            </header>

            {comparedPrograms.length === 0 ? (
              <p className="empty-line">Add up to 3 programs from the match list to compare.</p>
            ) : (
              <div className="compare-grid">
                {comparedPrograms.map((item) => (
                  <article key={item.program.id}>
                    <h3>{item.program.name}</h3>
                    <p>{item.program.organization}</p>
                    <p>{item.score}% overall fit</p>
                    <p>{item.confidence}% confidence</p>
                    <p>{fitTierLabel[item.fitTier]}</p>
                    <p>Cost: {formatUsd(item.program.averageCostUsd)}</p>
                    <p>Duration: {item.program.durationWeeks} weeks</p>
                    <p>Deadline: {item.program.applicationDeadline}</p>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <header className="card-header">
              <h2>Recent API Runs</h2>
              <p>Backend match sessions generated during this demo.</p>
            </header>

            {runHistory.length === 0 ? (
              <p className="empty-line">No sessions yet. Run matching to create history.</p>
            ) : (
              <div className="history-list">
                {runHistory.map((session) => (
                  <article key={session.id}>
                    <strong>{session.studentName || 'Student'}</strong>
                    <p>
                      {session.topProgram} • {session.topScore}% • {fitTierLabel[session.topTier]} •{' '}
                      {session.confidence}% confidence
                    </p>
                    <span>{formatDateTime(session.createdAt)}</span>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </section>

      <footer className={`status tone-${status.tone}`}>{status.message}</footer>
    </main>
  )
}

export default App
