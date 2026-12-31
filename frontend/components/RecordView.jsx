import { useCallback, useState } from 'react'
import { Upload } from 'lucide-react'
import { useData, useAction } from '../hooks/useData'
import { State, Feedback, TextField, field } from './Common'
export function RecordView({ api, id, edit, updated, refresh }) {
  const record = useData(
    useCallback((signal) => api.record(id, signal), [api, id, updated]),
  )
  const data = record.data
  const action = useAction()
  const [filename, setFilename] = useState('')
  const reload = record.refresh
  const editing = edit && data?.appointment_status === 'in_progress'
  return (
    <>
      <button className="link" onClick={reload}>Refresh record</button>
      <State query={record} />
      {data && (
        <fieldset disabled={action.busy} className="clinical-grid">
          <section className="panel">
            <h2>{editing ? 'Visit notes' : 'Consultation notes'}</h2>
            <h3>Symptoms</h3>
            <p>{data.symptoms}</p>
            {editing ? (
              <>
                <form
                  id="finish-visit"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const d = new FormData(e.currentTarget)
                    if (
                      confirm(
                        'Complete this consultation? No further prescriptions or reports can be added.',
                      )
                    )
                      action.run(async () => {
                        await api.complete(
                          id,
                          field(d, 'diagnosis'),
                          field(d, 'notes'),
                        )
                        reload()
                        refresh()
                      }, 'Consultation completed.')
                  }}
                >
                  <TextField name="diagnosis" label="Diagnosis" />
                  <TextField name="notes" label="Doctor’s notes" />
                </form>
              </>
            ) : (
              data.diagnosis && (
                <>
                  <h3>Diagnosis</h3>
                  <p>{data.diagnosis}</p>
                  <h3>Doctor’s notes</h3>
                  <p>{data.notes}</p>
                </>
              )
            )}
          </section>
          <div className="grid gap-5 content-start min-w-0">
            <section className="panel">
              <h2>{editing ? 'Prescription & reports' : 'Prescription'}</h2>
              {data.prescriptions.map((p) => (
                <p key={p.prescription_id}>{p.document}</p>
              ))}

              {editing ? (
                <>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      const form = e.currentTarget,
                        d = new FormData(form)
                      action.run(async () => {
                        await api.prescribe(id, field(d, 'document'))
                        form.reset()
                        reload()
                      }, 'Prescription added.')
                    }}
                  >
                    <TextField label="Prescription text" name="document" />
                    <button>Add prescription</button>
                  </form>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      const form = e.currentTarget,
                        file = new FormData(form).get('file')
                      action.run(async () => {
                        if (
                          !(file instanceof File) ||
                          file.type !== 'application/pdf' ||
                          file.size > 5242880 ||
                          !file.size
                        )
                          throw Error('Choose a PDF up to 5 MiB.')
                        await api.upload(id, file)
                        setFilename('')
                        form.reset()
                        reload()
                      }, 'Report uploaded.')
                    }}
                  >
                    <label>
                      Upload a report
                      <span className="uploader">
                        <Upload size={22} />
                        <b>{filename || 'Choose a PDF report'}</b>One PDF at a
                        time, up to 5 MiB
                        <input
                          onChange={(event) =>
                            setFilename(event.target.files[0]?.name || '')
                          }
                          type="file"
                          name="file"
                          accept="application/pdf"
                          required
                        />
                      </span>
                    </label>
                    <button>Upload report</button>
                  </form>
                  <Feedback action={action} />
                </>
              ) : (
                !data.prescriptions.length && <p>No prescriptions issued.</p>
              )}
            </section>
            {(!editing || data.reports.length > 0) && (
              <section className="panel">
                <h2>Reports</h2>
                {!data.reports.length && <p>No reports uploaded.</p>}
                {data.reports.map((r) => (
                  <button
                    className="link"
                    disabled={action.busy}
                    key={r.report_id}
                    onClick={() =>
                      action.run(() => api.download(id, r.report_id))
                    }
                  >
                    Download report #{r.report_id} (PDF)
                  </button>
                ))}
              </section>
            )}
            {!editing && <Feedback action={action} />}
          </div>
          {editing && (
            <div className="row col-span-full">
              <small>
                Add prescriptions and reports before completing the visit.
              </small>
              <button form="finish-visit">Complete consultation</button>
            </div>
          )}
        </fieldset>
      )}
    </>
  )
}
