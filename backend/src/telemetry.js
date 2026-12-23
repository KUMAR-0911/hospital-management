import { logs, SeverityNumber } from '@opentelemetry/api-logs'

let shutdown
export async function startTelemetry() {
  const connectionString = process.env.APPLICATIONINSIGHTS_CONNECTION_STRING
  if (!connectionString) {
    if (process.env.NODE_ENV === 'production') throw new Error('Missing APPLICATIONINSIGHTS_CONNECTION_STRING')
    return
  }
  const { useAzureMonitor, shutdownAzureMonitor } = await import('@azure/monitor-opentelemetry')
  // Emit only explicitly selected request fields. Raw URLs and SQL may contain patient data.
  useAzureMonitor({
    azureMonitorExporterOptions: { connectionString, disableOfflineStorage: true },
    enableLiveMetrics: false,
    enableTraceBasedSamplingForLogs: false,
    instrumentationOptions: {
      http: { enabled: false },
      postgreSql: { enabled: false },
      console: { enabled: false }
    }
  })
  shutdown = shutdownAzureMonitor
}

export function logRequest(attributes) {
  const status = attributes.status
  const severityNumber = status >= 500 ? SeverityNumber.ERROR :
    !status || status >= 400 ? SeverityNumber.WARN : SeverityNumber.INFO
  if (!shutdown) return console.log(JSON.stringify(attributes))
  logs.getLogger('hospital.api').emit({ body: 'HTTP request', severityNumber, attributes })
}

export async function stopTelemetry() {
  await shutdown?.()
}
