import { useEffect, useState } from "react";
import styles from "./AdminEmailTemplates.module.css";

export default function AdminEmailTemplates() {
  const [templates, setTemplates] = useState([]);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [preview, setPreview] = useState(null);
  const [customVariables, setCustomVariables] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [iframeKey, setIframeKey] = useState(0);

  useEffect(() => {
    fetchTemplates();
  }, []);

  const fetchTemplates = async () => {
    try {
      setLoading(true);
      const response = await fetch("/ABRI/api/admin/email-templates", {
        credentials: "include",
      });
      if (!response.ok) {
        throw new Error(`Failed to fetch templates: ${response.statusText}`);
      }
      const data = await response.json();
      setTemplates(data.data);
      setError(null);
    } catch (err) {
      setError(err.message);
      console.error("Error fetching templates:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchTemplatePreview = async (templateId) => {
    try {
      const response = await fetch(`/ABRI/api/admin/email-templates/${templateId}`, {
        credentials: "include",
      });
      if (!response.ok) {
        throw new Error(`Failed to fetch template: ${response.statusText}`);
      }
      const data = await response.json();
      setSelectedTemplate(data.data);
      setPreview(data.data.preview);
      setCustomVariables(data.data.preview.dummyData || {});
      setIframeKey((prev) => prev + 1);
      setError(null);
    } catch (err) {
      setError(err.message);
      console.error("Error fetching template preview:", err);
    }
  };

  const handleVariableChange = async (key, value) => {
    const updated = { ...customVariables, [key]: value };
    setCustomVariables(updated);

    if (selectedTemplate) {
      try {
        const response = await fetch(
          `/ABRI/api/admin/email-templates/${selectedTemplate.id}/preview`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ variables: updated }),
          }
        );
        if (!response.ok) {
          throw new Error(`Failed to preview: ${response.statusText}`);
        }
        const data = await response.json();
        setPreview(data.data.preview);
        setIframeKey((prev) => prev + 1);
      } catch (err) {
        console.error("Error previewing template:", err);
      }
    }
  };

  if (loading) {
    return <div className={styles.loading}>Loading templates...</div>;
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h1>Email Templates Management</h1>
        <p className={styles.subtitle}>View and preview all platform email templates with ABRI branding</p>
      </div>

      {error && <div className={styles.error}>Error: {error}</div>}

      <div className={styles.content}>
        {/* Templates List Sidebar */}
        <div className={styles.sidebar}>
          <div className={styles.sidebarHeader}>
            <h2>Templates ({templates.length})</h2>
          </div>
          <div className={styles.templatesGrid}>
            {templates.map((template) => (
              <button
                key={template.id}
                className={`${styles.templateItem} ${
                  selectedTemplate?.id === template.id ? styles.active : ""
                }`}
                onClick={() => fetchTemplatePreview(template.id)}
              >
                <div className={styles.templateName}>{template.name}</div>
                <div className={styles.templateMeta}>
                  {template.variables?.length > 0 && (
                    <span className={styles.badge}>{template.variables.length} vars</span>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Preview Panel */}
        <div className={styles.preview}>
          {selectedTemplate ? (
            <>
              <div className={styles.previewHeader}>
                <div>
                  <h2>{selectedTemplate.name}</h2>
                  <p className={styles.description}>{selectedTemplate.description}</p>
                </div>
              </div>

              {/* Subject Line */}
              <div className={styles.section}>
                <h3>Subject Line</h3>
                <div className={styles.subjectPreview}>
                  {preview?.subject || "Subject line will appear here"}
                </div>
              </div>

              {/* Variables Editor */}
              {selectedTemplate.variables && selectedTemplate.variables.length > 0 && (
                <div className={styles.section}>
                  <h3>Edit Variables</h3>
                  <div className={styles.variablesGrid}>
                    {selectedTemplate.variables.map((variable) => (
                      <div key={variable} className={styles.variableField}>
                        <label>{variable}</label>
                        <input
                          type="text"
                          value={customVariables[variable] || ""}
                          onChange={(e) => handleVariableChange(variable, e.target.value)}
                          placeholder={`Enter ${variable}`}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Email Preview */}
              <div className={styles.section}>
                <h3>Email Preview</h3>
                <div className={styles.emailPreviewContainer}>
                  <div className={styles.emailDevice}>
                    <div className={styles.deviceFrame}>
                      <iframe
                        key={iframeKey}
                        className={styles.emailFrame}
                        srcDoc={preview?.html}
                        title="Email preview"
                      />
                    </div>
                  </div>

                  {/* Mobile Preview */}
                  <div className={styles.emailDevice + " " + styles.mobile}>
                    <div className={styles.deviceFrame}>
                      <iframe
                        key={`mobile-${iframeKey}`}
                        className={styles.emailFrame}
                        srcDoc={preview?.html}
                        title="Mobile email preview"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Plain Text Fallback */}
              <div className={styles.section}>
                <h3>Plain Text Version</h3>
                <pre className={styles.plainTextPreview}>{preview?.text || "No plain text"}</pre>
              </div>
            </>
          ) : (
            <div className={styles.noSelection}>
              <p>Select a template from the list to view its preview</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
