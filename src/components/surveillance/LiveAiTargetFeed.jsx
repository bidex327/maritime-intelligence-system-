
import { useEffect, useRef, useState } from 'react'
import axios from 'axios'
import {
  Camera,
  Circle,
  Video,
  VideoOff,
  ScanLine,
  Wifi,
  Upload,
  LoaderCircle,
  AlertCircle,
  Film,
  Trash2,
} from 'lucide-react'

const AI_API_BASE_URL = import.meta.env.VITE_AI_API_BASE_URL

const MAX_IMAGE_SIZE = 10 * 1024 * 1024
const MAX_VIDEO_SIZE = 100 * 1024 * 1024
const MAX_VIDEO_DURATION = 30
const VIDEO_EXTENSIONS = ['mp4', 'mov', 'avi']

function LiveAITargetFeed({ onDetectionResult }) {
  const [selectedFile, setSelectedFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Browser camera states
  const [liveActive, setLiveActive] = useState(false)
  const [liveConnecting, setLiveConnecting] = useState(false)
  const [liveConnected, setLiveConnected] = useState(false)
  const [liveResult, setLiveResult] = useState(null)

  // Camera selection
  const [cameraDevices, setCameraDevices] = useState([])
  const [selectedCameraId, setSelectedCameraId] = useState('')

  // OBS and drone network source states
  const [selectedSource, setSelectedSource] = useState('webcam')
  const [streamUrl, setStreamUrl] = useState('')
  const [networkActive, setNetworkActive] = useState(false)
  const [networkConnecting, setNetworkConnecting] = useState(false)
  const [networkStatus, setNetworkStatus] = useState(null)

  const fileInputRef = useRef(null)
  const requestIdRef = useRef(0)
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const socketRef = useRef(null)
  const waitingForFrameRef = useRef(false)
  const liveActiveRef = useRef(false)
  const networkActiveRef = useRef(false)

  const isVideo = selectedFile
    ? VIDEO_EXTENSIONS.includes(
        selectedFile.name.split('.').pop()?.toLowerCase(),
      )
    : false

  const isBrowserCamera =
    selectedSource === 'webcam' || selectedSource === 'virtual'

  const isNetworkSource =
    selectedSource === 'obs' || selectedSource === 'drone'

  const baseUrl = AI_API_BASE_URL?.replace(/\/$/, '')

  const videoFeedUrl = baseUrl ? `${baseUrl}/video` : ''

  // Release preview URLs when the selected file changes.
  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl('')
      return
    }

    const objectUrl = URL.createObjectURL(selectedFile)
    setPreviewUrl(objectUrl)

    return () => URL.revokeObjectURL(objectUrl)
  }, [selectedFile])

  // Load available browser camera devices.
  async function loadCameraDevices() {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return

      const devices = await navigator.mediaDevices.enumerateDevices()

      const cameras = devices.filter(
        (device) => device.kind === 'videoinput',
      )

      setCameraDevices(cameras)
    } catch (err) {
      console.error('Could not load camera devices:', err)
    }
  }

  // Refresh available camera devices when devices change.
  useEffect(() => {
    loadCameraDevices()

    navigator.mediaDevices?.addEventListener(
      'devicechange',
      loadCameraDevices,
    )

    return () => {
      navigator.mediaDevices?.removeEventListener(
        'devicechange',
        loadCameraDevices,
      )
    }
  }, [])

  // Stop browser camera and WebSocket.
  function stopLiveCamera() {
    liveActiveRef.current = false
    waitingForFrameRef.current = false

    if (socketRef.current) {
      socketRef.current.onopen = null
      socketRef.current.onmessage = null
      socketRef.current.onerror = null
      socketRef.current.onclose = null

      if (
        socketRef.current.readyState === WebSocket.OPEN ||
        socketRef.current.readyState === WebSocket.CONNECTING
      ) {
        socketRef.current.close()
      }

      socketRef.current = null
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null
    }

    setLiveActive(false)
    setLiveConnecting(false)
    setLiveConnected(false)
    setLiveResult(null)

    onDetectionResult?.(null, false)
  }

  // Stop backend network stream.
  async function stopNetworkSource() {
    networkActiveRef.current = false

    try {
      if (baseUrl) {
        await axios.post(`${baseUrl}/source/stop`)
      }
    } catch (err) {
      console.error('Could not stop network source:', err)
    }

    setNetworkActive(false)
    setNetworkConnecting(false)
    setNetworkStatus(null)

    onDetectionResult?.(null, false)
  }

  // Clean up camera and network resources when the component unmounts.
  useEffect(() => {
    return () => {
      liveActiveRef.current = false
      networkActiveRef.current = false

      if (socketRef.current) {
        socketRef.current.close()
      }

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
      }
    }
  }, [])

  // Send browser camera frames to the backend WebSocket.
  function sendLiveFrame() {
    const video = videoRef.current
    const canvas = canvasRef.current
    const socket = socketRef.current

    if (
      !liveActiveRef.current ||
      !video ||
      !canvas ||
      !socket ||
      socket.readyState !== WebSocket.OPEN ||
      waitingForFrameRef.current
    ) {
      return
    }

    if (
      video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
      !video.videoWidth ||
      !video.videoHeight
    ) {
      return
    }

    const scale = Math.min(1, 640 / video.videoWidth)

    canvas.width = Math.max(
      1,
      Math.round(video.videoWidth * scale),
    )

    canvas.height = Math.max(
      1,
      Math.round(video.videoHeight * scale),
    )

    const context = canvas.getContext('2d')

    if (!context) return

    context.drawImage(
      video,
      0,
      0,
      canvas.width,
      canvas.height,
    )

    canvas.toBlob(
      (blob) => {
        if (
          !blob ||
          !liveActiveRef.current ||
          !socketRef.current ||
          socketRef.current.readyState !== WebSocket.OPEN
        ) {
          return
        }

        waitingForFrameRef.current = true

        blob.arrayBuffer()
          .then((buffer) => {
            if (
              liveActiveRef.current &&
              socketRef.current?.readyState === WebSocket.OPEN
            ) {
              socketRef.current.send(buffer)
            } else {
              waitingForFrameRef.current = false
            }
          })
          .catch(() => {
            waitingForFrameRef.current = false
          })
      },
      'image/jpeg',
      0.65,
    )
  }

  // Start laptop webcam or OBS Virtual Camera.
  async function startLiveCamera() {
    setError('')
    setLiveResult(null)
    setResult(null)
    setSelectedFile(null)
    setPreviewUrl('')

    onDetectionResult?.(null, false)

    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        'Camera access is not available. Use localhost or HTTPS and try again.',
      )
      return
    }

    if (!AI_API_BASE_URL) {
      setError(
        'API URL is missing. Check VITE_AI_API_BASE_URL in your frontend environment settings.',
      )
      return
    }

    setLiveConnecting(true)

    try {
      const videoConstraints = selectedCameraId
        ? {
            deviceId: { exact: selectedCameraId },
            width: { ideal: 640 },
            height: { ideal: 360 },
          }
        : {
            width: { ideal: 640 },
            height: { ideal: 360 },
            facingMode: 'environment',
          }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false,
      })

      streamRef.current = stream

      // Refresh labels after camera permission is granted.
      await loadCameraDevices()

      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }

      const apiUrl = new URL(AI_API_BASE_URL)

      apiUrl.protocol =
        apiUrl.protocol === 'https:' ? 'wss:' : 'ws:'

      apiUrl.pathname =
        `${apiUrl.pathname.replace(/\/$/, '')}/ws/live`

      apiUrl.search = ''
      apiUrl.hash = ''

      const socket = new WebSocket(apiUrl.toString())

      socket.binaryType = 'arraybuffer'
      socketRef.current = socket

      liveActiveRef.current = true
      setLiveActive(true)

      socket.onopen = () => {
        setLiveConnecting(false)
      }

      socket.onmessage = (event) => {
        let data

        try {
          data = JSON.parse(event.data)
        } catch {
          waitingForFrameRef.current = false
          return
        }

        if (data.type === 'ready') {
          setLiveConnected(true)
          setLiveConnecting(false)
          sendLiveFrame()
          return
        }

        if (data.type === 'detection') {
          waitingForFrameRef.current = false

          const normalized = {
            ...data,
            success: true,
            model: data.model ?? 'vessel_poc_best.pt',
            image: {
              width: data.width ?? data.image?.width ?? 0,
              height: data.height ?? data.image?.height ?? 0,
            },
          }

          setLiveResult(normalized)
          onDetectionResult?.(normalized, false)

          window.setTimeout(sendLiveFrame, 80)
          return
        }

        if (data.type === 'error') {
          waitingForFrameRef.current = false

          setError(
            data.message ||
            'The live detection service returned an error.',
          )

          window.setTimeout(sendLiveFrame, 500)
        }
      }

      socket.onerror = () => {
        setError(
          'Could not connect to the live detection WebSocket. Check that the backend is running and /ws/live is available.',
        )

        setLiveConnecting(false)
      }

      socket.onclose = () => {
        waitingForFrameRef.current = false
        setLiveConnected(false)

        if (liveActiveRef.current) {
          setError(
            'The live detection connection closed. Stop the camera and try again.',
          )

          liveActiveRef.current = false
          setLiveActive(false)
        }
      }
    } catch (err) {
      stopLiveCamera()

      setError(
        err.name === 'NotAllowedError'
          ? 'Camera permission was denied. Allow camera access in your browser and try again.'
          : err.name === 'NotFoundError'
            ? 'The selected camera was not found. Check that OBS Virtual Camera is running.'
            : err.message || 'Could not start the live camera.',
      )
    } finally {
      setLiveConnecting(false)
    }
  }

  // Start OBS Studio or drone network stream.
  async function startNetworkSource() {
    if (!AI_API_BASE_URL) {
      setError('API URL is missing. Check your frontend environment settings.')
      return
    }

    if (!streamUrl.trim()) {
      setError('Enter the OBS or drone stream URL.')
      return
    }

    try {
      stopLiveCamera()

      setError('')
      setResult(null)
      setLiveResult(null)
      setNetworkConnecting(true)
      setNetworkStatus(null)

      onDetectionResult?.(null, false)

      const response = await axios.post(`${baseUrl}/source`, {
        source_type: selectedSource,
        stream_url: streamUrl.trim(),
      })

      networkActiveRef.current = true
      setNetworkActive(true)

      setNetworkStatus({
        active: false,
        message: response.data.message || 'Connecting to stream...',
      })
    } catch (err) {
      setNetworkActive(false)
      networkActiveRef.current = false

      setError(
        err.response?.data?.detail ||
        err.message ||
        'Could not start the network video source.',
      )
    } finally {
      setNetworkConnecting(false)
    }
  }

  // Poll the backend for live network source status and detections.
  useEffect(() => {
    if (!networkActive) return

    let cancelled = false

    const checkNetworkStatus = async () => {
      try {
        const response = await axios.get(`${baseUrl}/source`)

        if (cancelled) return

        const data = response.data

        setNetworkStatus(data)

        if (data.active) {
          const normalized = {
            success: true,
            model: 'vessel_poc_best.pt',
            detection_count: data.detection_count ?? 0,
            detections: data.detections ?? [],
            image: {
              width: data.width ?? 0,
              height: data.height ?? 0,
            },
            source_type: data.type,
          }

          onDetectionResult?.(normalized, false)
        } else if (
          data.message &&
          data.message.toLowerCase().includes('could not open')
        ) {
          setError(data.message)
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err.response?.data?.detail ||
            'Could not retrieve network stream status.',
          )
        }
      }
    }

    checkNetworkStatus()

    const intervalId = window.setInterval(
      checkNetworkStatus,
      1000,
    )

    return () => {
      cancelled = true
      window.clearInterval(intervalId)
    }
  }, [networkActive, baseUrl, onDetectionResult])

  // Start the currently selected source.
  function startSelectedSource() {
    if (selectedSource === 'obs' || selectedSource === 'drone') {
      startNetworkSource()
    } else {
      startLiveCamera()
    }
  }

  // Clear the current selection and results.
  async function clearDetectionResults() {
    stopLiveCamera()

    if (networkActiveRef.current) {
      await stopNetworkSource()
    }

    setLiveResult(null)

    requestIdRef.current += 1

    setSelectedFile(null)
    setPreviewUrl('')
    setResult(null)
    setLoading(false)
    setError('')

    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }

    onDetectionResult?.(null, false)
  }

  // Validate uploaded image or video.
  async function handleFileChange(event) {
    const file = event.target.files?.[0]

    event.target.value = ''

    if (!file) return

    const extension = file.name.split('.').pop()?.toLowerCase()
    const video = VIDEO_EXTENSIONS.includes(extension)
    const image = file.type.startsWith('image/')

    if (!image && !video) {
      setError('Please select an image or an MP4, MOV, or AVI video.')
      return
    }

    if (video && file.type && !file.type.startsWith('video/')) {
      setError('The selected video file type is not supported.')
      return
    }

    const maxSize = video ? MAX_VIDEO_SIZE : MAX_IMAGE_SIZE

    if (file.size > maxSize) {
      setError(
        video
          ? 'Video size must not exceed 100 MB.'
          : 'Image size must not exceed 10 MB.',
      )
      return
    }

    if (video) {
      const temporaryUrl = URL.createObjectURL(file)

      try {
        const duration = await new Promise((resolve, reject) => {
          const videoElement = document.createElement('video')

          videoElement.preload = 'metadata'

          videoElement.onloadedmetadata = () => {
            resolve(videoElement.duration)
            videoElement.removeAttribute('src')
            videoElement.load()
          }

          videoElement.onerror = () => {
            reject(new Error('The video could not be opened.'))
          }

          videoElement.src = temporaryUrl
        })

        if (!Number.isFinite(duration)) {
          setError('Could not determine the video duration.')
          return
        }

        if (duration > MAX_VIDEO_DURATION) {
          setError('Please choose a video that is 30 seconds or shorter.')
          return
        }
      } catch {
        setError(
          'Could not read this video. Try another MP4, MOV, or AVI file.',
        )
        return
      } finally {
        URL.revokeObjectURL(temporaryUrl)
      }
    }

    stopLiveCamera()

    if (networkActiveRef.current) {
      await stopNetworkSource()
    }

    setLiveResult(null)

    requestIdRef.current += 1

    setSelectedFile(file)
    setResult(null)
    setError('')
    setLoading(false)

    onDetectionResult?.(null, false)
  }

  // Run image or video detection.
  async function handleDetection() {
    if (!selectedFile) {
      setError('Please select an image or video first.')
      return
    }

    if (!AI_API_BASE_URL) {
      setError('API URL is missing. Check your frontend environment settings.')
      return
    }

    const formData = new FormData()
    formData.append('file', selectedFile)

    const video = VIDEO_EXTENSIONS.includes(
      selectedFile.name.split('.').pop()?.toLowerCase(),
    )

    const endpoint = video ? '/detect-video' : '/detect'
    const currentRequestId = ++requestIdRef.current

    setLoading(true)
    setError('')
    setResult(null)

    try {
      const response = await axios.post(
        `${baseUrl}${endpoint}`,
        formData,
      )

      if (currentRequestId !== requestIdRef.current) return

      const data = response.data

      setResult(data)
      onDetectionResult?.(data, video)
    } catch (err) {
      if (currentRequestId !== requestIdRef.current) return

      const detail = err.response?.data?.detail

      setError(
        typeof detail === 'string'
          ? detail
          : err.message || 'Detection failed. Please try again.',
      )
    } finally {
      if (currentRequestId === requestIdRef.current) {
        setLoading(false)
      }
    }
  }

  const detections = result?.detections ?? []
  const frames = result?.frames ?? []

  const imageWidth = result?.image?.width ?? 0
  const imageHeight = result?.image?.height ?? 0

  const detectionCount = isVideo
    ? result?.total_detections ?? 0
    : result?.detection_count ?? detections.length

  const hasContent = Boolean(
    selectedFile ||
    result ||
    error ||
    liveActive ||
    liveResult ||
    networkActive,
  )

  function formatTimestamp(value) {
    if (typeof value === 'string' && value.includes(':')) {
      return value
    }

    const seconds = Number(value ?? 0)

    if (!Number.isFinite(seconds)) {
      return 'Unknown time'
    }

    const minutes = Math.floor(seconds / 60)
    const remainingSeconds = (seconds % 60).toFixed(1).padStart(4, '0')

    return `${minutes}:${remainingSeconds}`
  }

  function formatConfidence(confidence) {
    const value = Number(confidence)

    return Number.isFinite(value)
      ? `${(value * 100).toFixed(1)}%`
      : '—'
  }

  const activeLiveResult = networkActive
    ? networkStatus?.detections
      ? {
          ...networkStatus,
          model: 'vessel_poc_best.pt',
        }
      : null
    : liveResult

  const activeDetectionCount =
    activeLiveResult?.detection_count ??
    activeLiveResult?.detections?.length ??
    0

  return (
    <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Choose an image or video for vessel detection"
            title="Upload an image or video"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 transition hover:bg-emerald-500/20 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            {isVideo ? (
              <Film className="h-5 w-5 text-emerald-400" />
            ) : (
              <Camera className="h-5 w-5 text-emerald-400" />
            )}
          </button>

          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-white">
              AI Vessel Detection
            </h3>

            <p className="text-xs text-slate-500">
              Live vessel monitoring and media analysis
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {hasContent && (
            <button
              type="button"
              onClick={clearDetectionResults}
              aria-label="Clear selected media and detection results"
              title="Clear image, video, and detection results"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-red-500/10 hover:text-red-400 focus:outline-none focus:ring-2 focus:ring-red-400"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}

          <Circle
            className={`h-2.5 w-2.5 ${
              loading || liveConnecting || networkConnecting
                ? 'animate-pulse fill-amber-400 text-amber-400'
                : liveConnected || networkStatus?.active || result?.success
                  ? 'fill-emerald-400 text-emerald-400'
                  : 'fill-slate-500 text-slate-500'
            }`}
          />

          <span className="text-xs font-medium text-slate-400">
            {liveConnecting || networkConnecting
              ? 'CONNECTING'
              : liveConnected || networkStatus?.active
                ? 'LIVE'
                : loading
                  ? 'ANALYSING'
                  : result?.success
                    ? 'ANALYSED'
                    : 'READY'}
          </span>
        </div>
      </div>

      {/* Preview */}
      <div className="relative aspect-video overflow-hidden bg-slate-900">
        {networkActive ? (
          <>
            <img
              src={videoFeedUrl}
              alt="Live OBS or drone video with AI detections"
              className="absolute inset-0 h-full w-full object-contain"
            />

            <div className="absolute left-3 top-3 flex items-center gap-2 rounded-md border border-slate-700/70 bg-slate-950/85 px-2.5 py-1.5">
              <span
                className={`h-2 w-2 rounded-full ${
                  networkStatus?.active
                    ? 'animate-pulse bg-emerald-400'
                    : 'bg-amber-400'
                }`}
              />

              <span className="text-[10px] font-medium uppercase tracking-wider text-white">
                {networkStatus?.active
                  ? `${selectedSource === 'obs' ? 'OBS' : 'Drone'} AI connected`
                  : 'Connecting network stream...'}
              </span>
            </div>

            <div className="absolute bottom-3 left-3 rounded-md bg-slate-950/85 px-2 py-1">
              <span className="text-[10px] font-medium text-emerald-400">
                {activeDetectionCount} vessel detection(s)
              </span>
            </div>
          </>
        ) : liveActive || liveConnecting ? (
          <>
            <video
              ref={videoRef}
              muted
              playsInline
              autoPlay
              className="absolute inset-0 h-full w-full object-contain"
            />

            <canvas ref={canvasRef} className="hidden" />

            {liveResult?.detections?.map((detection, index) => {
              const box = detection.bbox ?? {}
              const width = liveResult.image?.width ?? 0
              const height = liveResult.image?.height ?? 0

              if (
                !width ||
                !height ||
                ![
                  box.x1,
                  box.y1,
                  box.x2,
                  box.y2,
                ].every(Number.isFinite)
              ) {
                return null
              }

              return (
                <div
                  key={`${detection.class_id}-${index}`}
                  className="absolute border-2 border-emerald-400"
                  style={{
                    left: `${(box.x1 / width) * 100}%`,
                    top: `${(box.y1 / height) * 100}%`,
                    width: `${((box.x2 - box.x1) / width) * 100}%`,
                    height: `${((box.y2 - box.y1) / height) * 100}%`,
                  }}
                >
                  <span className="absolute -top-6 left-0 whitespace-nowrap rounded bg-emerald-400 px-1.5 py-1 text-[10px] font-semibold text-slate-950">
                    {detection.class_name} (
                    {formatConfidence(detection.confidence)})
                  </span>
                </div>
              )
            })}

            <div className="absolute left-3 top-3 flex items-center gap-2 rounded-md border border-slate-700/70 bg-slate-950/85 px-2.5 py-1.5">
              <span
                className={`h-2 w-2 rounded-full ${
                  liveConnected
                    ? 'animate-pulse bg-emerald-400'
                    : 'bg-amber-400'
                }`}
              />

              <span className="text-[10px] font-medium uppercase tracking-wider text-white">
                {liveConnected ? 'Live AI connected' : 'Connecting live AI...'}
              </span>
            </div>

            {liveResult && (
              <div className="absolute bottom-3 left-3 rounded-md bg-slate-950/85 px-2 py-1">
                <span className="text-[10px] font-medium text-emerald-400">
                  {activeDetectionCount} vessel detection(s)
                </span>
              </div>
            )}
          </>
        ) : previewUrl ? (
          isVideo ? (
            <video
              src={previewUrl}
              controls
              className="absolute inset-0 h-full w-full object-contain"
            />
          ) : (
            <>
              <img
                src={previewUrl}
                alt="Selected vessel for AI detection"
                className="absolute inset-0 h-full w-full object-contain"
              />

              {result?.success &&
                imageWidth > 0 &&
                imageHeight > 0 &&
                detections.map((detection, index) => {
                  const { x1, y1, x2, y2 } = detection.bbox ?? {}

                  if (![x1, y1, x2, y2].every(Number.isFinite)) {
                    return null
                  }

                  return (
                    <div
                      key={`${detection.class_id}-${index}`}
                      className="absolute border-2 border-emerald-400"
                      style={{
                        left: `${(x1 / imageWidth) * 100}%`,
                        top: `${(y1 / imageHeight) * 100}%`,
                        width: `${((x2 - x1) / imageWidth) * 100}%`,
                        height: `${((y2 - y1) / imageHeight) * 100}%`,
                      }}
                    >
                      <span className="absolute -top-6 left-0 whitespace-nowrap rounded bg-emerald-400 px-1.5 py-1 text-[10px] font-semibold text-slate-950">
                        {detection.class_name} (
                        {formatConfidence(detection.confidence)})
                      </span>

                      <ScanLine className="absolute right-1 top-1 h-3 w-3 text-emerald-300" />
                    </div>
                  )
                })}
            </>
          )
        ) : (
          <div
            onClick={startSelectedSource}
            role="button"
            tabIndex={0}
            aria-label="Click to start selected live video source"
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                startSelectedSource()
              }
            }}
            className="absolute inset-0 flex cursor-pointer flex-col items-center justify-center gap-3 text-slate-500 transition hover:bg-slate-800/40 hover:text-emerald-400 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-emerald-400"
          >
            <Camera className="h-12 w-12 opacity-60" />

            <p className="text-sm">
              Select a video source to begin
            </p>

            <span className="text-xs text-slate-600">
              Webcam, OBS Virtual Camera, OBS Stream or Drone
            </span>
          </div>
        )}

        <div className="absolute left-3 top-3 flex items-center gap-2 rounded-md border border-slate-700/70 bg-slate-950/80 px-2.5 py-1.5 backdrop-blur-sm">
          {networkActive ? (
            <Wifi className="h-3.5 w-3.5 text-emerald-400" />
          ) : isVideo ? (
            <Film className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <Camera className="h-3.5 w-3.5 text-emerald-400" />
          )}

          <span className="text-[10px] font-medium uppercase tracking-wider text-slate-300">
            {networkActive
              ? selectedSource === 'obs'
                ? 'OBS Network Feed'
                : 'Drone Network Feed'
              : liveActive
                ? selectedSource === 'virtual'
                  ? 'OBS Virtual Camera'
                  : 'Live Camera'
                : isVideo
                  ? 'Video Analysis'
                  : 'Image Analysis'}
          </span>
        </div>

        {result?.success && (
          <div className="absolute bottom-3 left-3 rounded-md bg-slate-950/80 px-2 py-1">
            <span className="text-[10px] font-medium text-emerald-400">
              {detectionCount} detection(s)
            </span>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="space-y-3 border-t border-slate-800 p-3">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,video/mp4,video/quicktime,video/x-msvideo,.mp4,.mov,.avi"
          onChange={handleFileChange}
          className="hidden"
        />

        {/* Source selection */}
        <div className="space-y-2">
          <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Live Video Source
          </label>

          <select
            value={selectedSource}
            onChange={(event) => {
              setSelectedSource(event.target.value)
              setError('')
            }}
            disabled={
              liveActive ||
              liveConnecting ||
              networkActive ||
              networkConnecting
            }
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-400 disabled:opacity-50"
          >
            <option value="webcam">Laptop Webcam</option>
            <option value="virtual">OBS Virtual Camera</option>
            <option value="obs">OBS Studio Network Stream</option>
            <option value="drone">Drone Network Stream</option>
          </select>

          {isBrowserCamera && (
            <div className="space-y-1">
              <label className="text-xs text-slate-500">
                Select camera device
              </label>

              <select
                value={selectedCameraId}
                onChange={(event) =>
                  setSelectedCameraId(event.target.value)
                }
                disabled={
                  liveActive ||
                  liveConnecting ||
                  networkActive
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-400 disabled:opacity-50"
              >
                <option value="">Default Camera</option>

                {cameraDevices.map((device, index) => (
                  <option
                    key={device.deviceId}
                    value={device.deviceId}
                  >
                    {device.label || `Camera ${index + 1}`}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={loadCameraDevices}
                className="text-xs text-emerald-400 hover:text-emerald-300"
              >
                Refresh camera devices
              </button>
            </div>
          )}

          {isNetworkSource && (
            <div className="space-y-1">
              <label className="text-xs text-slate-500">
                {selectedSource === 'obs'
                  ? 'OBS stream URL'
                  : 'Drone stream URL'}
              </label>

              <input
                type="text"
                value={streamUrl}
                onChange={(event) => setStreamUrl(event.target.value)}
                disabled={networkActive || networkConnecting}
                placeholder="rtsp://your-stream-address/path"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none placeholder:text-slate-600 focus:border-emerald-400 disabled:opacity-50"
              />

              <p className="text-xs text-slate-500">
                Enter an RTSP stream URL accessible to your backend.
                RTMP streams require a compatible stream receiver such as MediaMTX.
              </p>
            </div>
          )}
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap gap-2">
          {!liveActive && !networkActive ? (
            <button
              type="button"
              onClick={startSelectedSource}
              disabled={
                loading ||
                liveConnecting ||
                networkConnecting
              }
              className="flex items-center gap-2 rounded-lg bg-emerald-500 px-3 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {liveConnecting || networkConnecting ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <Video className="h-4 w-4" />
              )}

              {liveConnecting || networkConnecting
                ? 'Connecting...'
                : 'Start Live Feed'}
            </button>
          ) : (
            <button
              type="button"
              onClick={
                networkActive
                  ? stopNetworkSource
                  : stopLiveCamera
              }
              className="flex items-center gap-2 rounded-lg bg-red-500 px-3 py-2 text-sm font-semibold text-white transition hover:bg-red-400"
            >
              <VideoOff className="h-4 w-4" />
              Stop Live Feed
            </button>
          )}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={loading}
            className="flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Upload className="h-4 w-4" />
            Choose Image / Video
          </button>

          <button
            type="button"
            onClick={handleDetection}
            disabled={!selectedFile || loading}
            className="flex items-center gap-2 rounded-lg bg-emerald-500 px-3 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <ScanLine className="h-4 w-4" />
            )}

            {loading ? 'Analysing...' : 'Detect Vessels'}
          </button>
        </div>

        <p className="text-xs text-slate-500">
          Webcam and OBS Virtual Camera use your browser camera.
          OBS and drone network feeds use the backend stream receiver.
          Images up to 10 MB · MP4, MOV and AVI videos up to 30 seconds and 100 MB.
        </p>

        {networkStatus?.message && (
          <p className="text-xs text-slate-400">
            Stream status: {networkStatus.message}
          </p>
        )}

        {selectedFile && (
          <p className="truncate text-xs text-slate-400">
            Selected: {selectedFile.name}
          </p>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Detection summary */}
        {(result?.success || liveResult || networkActive) && (
          <>
            <div className="grid grid-cols-2 divide-x divide-slate-800 rounded-lg border border-slate-800">
              <div className="min-w-0 p-3">
                <p className="text-[10px] uppercase tracking-wider text-slate-500">
                  {networkActive
                    ? 'Network Frame Detections'
                    : liveActive
                      ? 'Live Frame Detections'
                      : isVideo
                        ? 'Total Frame Detections'
                        : 'Detected Targets'}
                </p>

                <p className="mt-1 text-lg font-semibold text-white">
                  {networkActive || liveActive
                    ? activeDetectionCount
                    : detectionCount}
                </p>
              </div>

              <div className="min-w-0 p-3">
                <p className="text-[10px] uppercase tracking-wider text-slate-500">
                  Model
                </p>

                <p className="mt-1 truncate text-sm font-medium text-emerald-400">
                  {networkActive || liveActive
                    ? 'vessel_poc_best.pt'
                    : result?.model ?? 'Unknown'}
                </p>
              </div>
            </div>

            {/* File detection results */}
            {!liveActive &&
              !networkActive &&
              (isVideo ? (
                frames.length > 0 ? (
                  <div className="space-y-3">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Video Frame Results
                    </h4>

                    {result.video?.frames_analysed != null && (
                      <p className="text-xs text-slate-500">
                        Frames analysed: {result.video.frames_analysed}
                      </p>
                    )}

                    {result.video?.duration_seconds != null && (
                      <p className="text-xs text-slate-500">
                        Video duration: {result.video.duration_seconds} seconds
                      </p>
                    )}

                    {frames.map((frame, frameIndex) => {
                      const frameDetections = frame.detections ?? []

                      return (
                        <div
                          key={`${frame.timestamp ?? frameIndex}`}
                          className="space-y-2 rounded-lg border border-slate-800 bg-slate-900/70 p-3"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <h5 className="text-sm font-semibold text-white">
                              Frame {frameIndex + 1}
                            </h5>

                            <span className="text-xs text-emerald-400">
                              {formatTimestamp(frame.timestamp)}
                            </span>
                          </div>

                          <p className="text-xs text-slate-500">
                            {frame.detection_count ?? frameDetections.length}{' '}
                            detection(s)
                          </p>

                          {frameDetections.length > 0 ? (
                            frameDetections.map((detection, index) => (
                              <div
                                key={`${detection.class_id}-${index}`}
                                className="flex items-center justify-between gap-3 border-t border-slate-800 pt-2"
                              >
                                <div className="min-w-0">
                                  <p className="truncate text-sm text-white">
                                    {detection.class_name ?? 'Unknown vessel'}
                                  </p>

                                  {detection.class_id != null && (
                                    <p className="text-xs text-slate-500">
                                      Class ID: {detection.class_id}
                                    </p>
                                  )}
                                </div>

                                <span className="shrink-0 text-sm font-semibold text-emerald-400">
                                  {formatConfidence(detection.confidence)}
                                </span>
                              </div>
                            ))
                          ) : (
                            <p className="text-xs text-slate-500">
                              No vessels detected in this frame.
                            </p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <p className="text-sm text-slate-400">
                    {detectionCount > 0
                      ? `${detectionCount} detections were returned, but the API response did not include a frames list.`
                      : 'No vessels were detected in this video.'}
                  </p>
                )
              ) : detections.length > 0 ? (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Detection Results
                  </h4>

                  {detections.map((detection, index) => (
                    <div
                      key={`${detection.class_id}-${index}`}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/70 p-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-white">
                          {detection.class_name ?? 'Unknown vessel'}
                        </p>

                        <p className="text-xs text-slate-500">
                          Class ID: {detection.class_id ?? 'Unknown'}
                        </p>
                      </div>

                      <span className="shrink-0 text-sm font-semibold text-emerald-400">
                        {formatConfidence(detection.confidence)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-400">
                  No vessels were detected in this image.
                </p>
              ))}

            {/* Live camera / network detection list */}
            {(liveActive || networkActive) &&
              activeLiveResult?.detections?.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Current Live Detections
                  </h4>

                  {activeLiveResult.detections.map((detection, index) => (
                    <div
                      key={`${detection.class_id}-${index}`}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/70 p-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-white">
                          {detection.class_name ?? 'Unknown vessel'}
                        </p>

                        <p className="text-xs text-slate-500">
                          Class ID: {detection.class_id ?? 'Unknown'}
                        </p>
                      </div>

                      <span className="shrink-0 text-sm font-semibold text-emerald-400">
                        {formatConfidence(detection.confidence)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

            {(liveActive || networkActive) &&
              activeDetectionCount === 0 && (
                <p className="text-sm text-slate-400">
                  No vessels detected in the current live frame.
                </p>
              )}
          </>
        )}
      </div>
    </section>
  )
}

export default LiveAITargetFeed
