
import { useEffect, useState } from 'react'
import axios from 'axios'
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock3,
  Crosshair,
  FileText,
  MapPin,
  UserCheck,
  Video,
  XCircle,
} from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'

function IncidentDetails() {
  const navigate = useNavigate()
  const { id } = useParams()

  const [detection, setDetection] = useState(null)
  const [analystName, setAnalystName] = useState('')
  const [analystComment, setAnalystComment] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    const fetchDetection = async () => {
      try {
        setLoading(true)
        setError('')

        const response = await axios.get(
          `${API_BASE_URL}/api/ai-detections/${id}`
        )

        const data = response.data.data || response.data

        setDetection(data)
        setAnalystName(data.reviewedBy || '')
        setAnalystComment(data.analystComment || '')
      } catch (err) {
        setError(
          err.response?.data?.message ||
            'Unable to retrieve this AI detection.'
        )
      } finally {
        setLoading(false)
      }
    }

    if (id) {
      fetchDetection()
    } else {
      setError('No detection ID was provided.')
      setLoading(false)
    }
  }, [id])

  // Submit human verification
  const handleReview = async (verificationStatus) => {
    if (!analystName.trim()) {
      setError('Please enter the analyst name before submitting your review.')
      setSuccess('')
      return
    }

    const currentStatus =
      detection?.verificationStatus || 'Unreviewed'

    // Prevent submitting the same decision again
    if (currentStatus === verificationStatus) {
      setError(`This detection is already marked as ${verificationStatus}.`)
      setSuccess('')
      return
    }

    // Request confirmation when changing an existing review
    if (currentStatus !== 'Unreviewed') {
      const confirmed = window.confirm(
        `This detection is currently marked "${currentStatus}". Are you sure you want to change it to "${verificationStatus}"?`
      )

      if (!confirmed) return
    }

    try {
      setSaving(true)
      setError('')
      setSuccess('')

      const response = await axios.patch(
        `${API_BASE_URL}/api/ai-detections/${id}/review`,
        {
          verificationStatus,
          reviewedBy: analystName.trim(),
          analystComment: analystComment.trim(),
        }
      )

      const updatedDetection = response.data.data || response.data

      setDetection(updatedDetection)
      setAnalystName(updatedDetection.reviewedBy || '')
      setAnalystComment(updatedDetection.analystComment || '')

      setSuccess(
        `Review successfully saved. Status: ${updatedDetection.verificationStatus}.`
      )
    } catch (err) {
      setError(
        err.response?.data?.message ||
          'Unable to submit the analyst review. Please try again.'
      )
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-slate-400">
        Loading detection details...
      </div>
    )
  }

  if (!detection) {
    return (
      <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-6">
        <p className="text-sm text-red-400">
          {error || 'Detection not found.'}
        </p>

        <button
          type="button"
          onClick={() => navigate('/alerts')}
          className="flex items-center gap-2 text-sm text-slate-300 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Alerts
        </button>
      </div>
    )
  }

  const status = detection.verificationStatus || 'Unreviewed'
  const confidence = `${Math.round((detection.confidence || 0) * 100)}%`

  const detectedAt = detection.detectedAt
    ? new Date(detection.detectedAt).toLocaleString()
    : 'Not available'

  const latitude = detection.position?.latitude
  const longitude = detection.position?.longitude

  const location =
    latitude !== undefined && longitude !== undefined
      ? `${latitude}, ${longitude}`
      : 'Location unavailable'

  const boundingBox = detection.boundingBox

  const detectionTitle = `${capitalize(detection.detectionType)} Detected`

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4">
        <button
          type="button"
          onClick={() => navigate('/alerts')}
          className="flex w-fit items-center gap-2 text-xs font-medium text-slate-500 transition hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Alerts
        </button>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm text-emerald-400">
                Detection Investigation
              </p>

              <span className="text-slate-700">/</span>

              <span className="font-mono text-[10px] uppercase tracking-wider text-slate-600">
                {detection._id}
              </span>
            </div>

            <h1 className="mt-1 text-2xl font-semibold text-white">
              {detectionTitle}
            </h1>

            <p className="mt-1 max-w-2xl text-sm leading-5 text-slate-500">
              Review the AI detection information and record a human
              verification decision.
            </p>
          </div>

          <StatusBadge status={status} />
        </div>
      </div>

      {/* Feedback Messages */}
      {error && (
        <div className="rounded-lg border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-400">
          {error}
        </div>
      )}

      {success && (
        <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm text-emerald-400">
          {success}
        </div>
      )}

      {/* Detection Summary */}
      <section className="rounded-xl border border-slate-800 bg-slate-900">
        <div className="flex items-center gap-3 border-b border-slate-800 p-5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-500/10">
            <Crosshair className="h-4 w-4 text-red-400" />
          </div>

          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-white">
              Detection Summary
            </h2>

            <p className="mt-1 text-xs text-slate-500">
              Information retrieved directly from the AI detection record.
            </p>
          </div>
        </div>

        <div className="grid divide-y divide-slate-800 sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
          <SummaryItem label="Detection ID" value={detection._id} mono />

          <SummaryItem
            label="Detected"
            value={detectedAt}
            icon={Clock3}
          />

          <SummaryItem
            label="GPS Position"
            value={location}
            icon={MapPin}
          />

          <SummaryItem
            label="AI Confidence"
            value={confidence}
            valueClass="text-emerald-400"
          />
        </div>
      </section>

      {/* Detection Evidence */}
      <section>
        <div className="mb-3">
          <h2 className="text-sm font-semibold text-white">
            Detection Evidence
          </h2>

          <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500">
            Available information recorded by the AI detection service.
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <EvidenceCard
            icon={Video}
            title="AI Detection"
            label="Detection Class"
            description={`The AI service identified this object as ${detection.detectionType}.`}
            status="Detected"
          />

          <EvidenceCard
            icon={Crosshair}
            title="Detection Source"
            label="Source"
            description={`This detection was received from the ${detection.source || 'unknown'} source.`}
            status={detection.source || 'Unknown'}
          />

          <EvidenceCard
            icon={MapPin}
            title="GPS Position"
            label="Recorded Location"
            description={`Latitude: ${latitude ?? 'N/A'} | Longitude: ${longitude ?? 'N/A'}`}
            status="Recorded"
          />
        </div>
      </section>

      {/* Detection Information */}
      <section className="rounded-xl border border-slate-800 bg-slate-900">
        <div className="flex items-center gap-3 border-b border-slate-800 p-5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-800">
            <Crosshair className="h-4 w-4 text-slate-300" />
          </div>

          <div>
            <h2 className="text-sm font-semibold text-white">
              Detection Information
            </h2>

            <p className="mt-1 text-xs text-slate-500">
              Technical details available for this detection record.
            </p>
          </div>
        </div>

        <div className="grid gap-5 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <InfoItem label="Detection Class" value={detection.detectionType} />
          <InfoItem label="Source" value={detection.source || 'Unknown'} />
          <InfoItem label="Confidence" value={confidence} />
          <InfoItem label="Verification Status" value={status} />
          <InfoItem label="Bounding Box X" value={boundingBox?.x ?? 'N/A'} />
          <InfoItem label="Bounding Box Y" value={boundingBox?.y ?? 'N/A'} />
          <InfoItem label="Bounding Box Width" value={boundingBox?.width ?? 'N/A'} />
          <InfoItem label="Bounding Box Height" value={boundingBox?.height ?? 'N/A'} />
        </div>
      </section>

      {/* Analyst Review */}
      <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-800 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10">
              <UserCheck className="h-4 w-4 text-emerald-400" />
            </div>

            <div>
              <h2 className="text-sm font-semibold text-white">
                Analyst Review
              </h2>

              <p className="mt-1 text-xs leading-5 text-slate-500">
                A human analyst must review the AI detection.
              </p>
            </div>
          </div>

          <span className="flex w-fit shrink-0 items-center gap-1.5 text-[10px] uppercase tracking-wider text-amber-400">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
            Human Verification
          </span>
        </div>

        <div className="space-y-4 p-5">
          <div className="rounded-lg border border-slate-800 bg-slate-950 p-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />

              <div>
                <p className="text-sm font-medium text-white">
                  AI detection requires human assessment.
                </p>

                <p className="mt-1 text-xs leading-5 text-slate-500">
                  The AI confidence score is not a human confirmation.
                  Review the available evidence before submitting a decision.
                </p>
              </div>
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-medium text-slate-400">
              Analyst Name
            </label>

            <input
              type="text"
              value={analystName}
              onChange={(e) => setAnalystName(e.target.value)}
              placeholder="Enter analyst name"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="mb-2 block text-xs font-medium text-slate-400">
              Analyst Comment
            </label>

            <textarea
              value={analystComment}
              onChange={(e) => setAnalystComment(e.target.value)}
              rows={3}
              placeholder="Explain why you are confirming or dismissing this detection..."
              className="w-full resize-y rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-emerald-500"
            />
          </div>

          {detection.reviewedAt && (
            <p className="text-xs text-slate-500">
              Last reviewed by {detection.reviewedBy || 'Unknown analyst'} on{' '}
              {new Date(detection.reviewedAt).toLocaleString()}.
            </p>
          )}

          {/* Review Buttons */}
          <div className="flex flex-col gap-3 border-t border-slate-800 pt-4 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={saving || status === 'False Positive'}
              onClick={() => handleReview('False Positive')}
              className="flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm font-medium text-slate-300 transition hover:border-slate-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              <XCircle className="h-4 w-4" />
              {saving
                ? 'Saving...'
                : status === 'False Positive'
                  ? 'Already False Positive'
                  : 'Mark False Positive'}
            </button>

            <button
              type="button"
              disabled={saving || status === 'Confirmed'}
              onClick={() => handleReview('Confirmed')}
              className="flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-medium text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {saving
                ? 'Saving...'
                : status === 'Confirmed'
                  ? 'Already Confirmed'
                  : 'Confirm Detection'}
            </button>
          </div>
        </div>
      </section>

      {/* Investigation Note */}
      <div className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />

        <div>
          <p className="text-xs font-medium text-slate-400">
            Investigation Note
          </p>

          <p className="mt-1 text-xs leading-5 text-slate-600">
            This page displays the information currently available in the AI
            detection record. Additional evidence such as video frames, AIS
            correlation and tracking history will appear when those data
            sources are integrated.
          </p>
        </div>
      </div>
    </div>
  )
}

function capitalize(value = '') {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

function SummaryItem({
  label,
  value,
  icon: Icon,
  valueClass = 'text-white',
  mono = false,
}) {
  return (
    <div className="min-w-0 p-4">
      <p className="text-[10px] uppercase tracking-wider text-slate-600">
        {label}
      </p>

      <div className="mt-2 flex items-center gap-2">
        {Icon && <Icon className="h-3.5 w-3.5 shrink-0 text-slate-500" />}

        <p
          className={`break-all text-sm font-medium ${valueClass} ${
            mono ? 'font-mono' : ''
          }`}
        >
          {value}
        </p>
      </div>
    </div>
  )
}

function EvidenceCard({
  icon: Icon,
  title,
  label,
  description,
  status,
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 transition hover:border-slate-700">
      <div className="flex items-start justify-between gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-800">
          <Icon className="h-4 w-4 text-slate-300" />
        </div>

        <span className="text-[9px] font-medium uppercase tracking-wider text-emerald-400">
          {status}
        </span>
      </div>

      <p className="mt-4 text-[9px] uppercase tracking-widest text-slate-600">
        {label}
      </p>

      <h3 className="mt-1 text-sm font-medium text-white">
        {title}
      </h3>

      <p className="mt-2 break-words text-xs leading-5 text-slate-500">
        {description}
      </p>
    </div>
  )
}

function InfoItem({ label, value }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] uppercase tracking-wider text-slate-600">
        {label}
      </p>

      <p className="mt-1 break-all text-sm font-medium text-slate-300">
        {value}
      </p>
    </div>
  )
}

function StatusBadge({ status }) {
  const styles = {
    Unreviewed: 'border-amber-500/20 bg-amber-500/10 text-amber-400',
    Confirmed: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-400',
    'False Positive': 'border-slate-700 bg-slate-800 text-slate-400',
  }

  return (
    <span
      className={`rounded-full border px-2.5 py-1 text-[10px] font-medium ${
        styles[status] || styles.Unreviewed
      }`}
    >
      {status}
    </span>
  )
}

export default IncidentDetails
