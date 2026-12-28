{{- define "docs-server.name" -}}
docs-server
{{- end -}}

{{- define "docs-server.selectorLabels" -}}
app.kubernetes.io/name: {{ include "docs-server.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}

{{- define "docs-server.labels" -}}
{{ include "docs-server.selectorLabels" . }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end -}}

{{/* By digest when one is given, else by tag: the chart's appVersion unless overridden. */}}
{{- define "docs-server.image" -}}
{{- if .Values.image.digest -}}
{{ .Values.image.repository }}@{{ .Values.image.digest }}
{{- else -}}
{{ .Values.image.repository }}:{{ .Values.image.tag | default .Chart.AppVersion }}
{{- end -}}
{{- end -}}
