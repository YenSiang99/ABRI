/**
 * Email templates management routes
 * Admin panel for viewing, previewing, and managing email templates
 */

import express from "express";
import { requireAdmin } from "../middleware/auth.js";
import { getAllTemplates, getDummyDataForTemplate, renderTemplate } from "../templates/emails/index.js";

const router = express.Router();

/**
 * GET /api/admin/email-templates
 * List all email templates
 */
router.get("/email-templates", requireAdmin, (req, res) => {
  const templates = getAllTemplates();

  res.json({
    success: true,
    data: templates.map((template) => ({
      id: template.id,
      name: template.name,
      subject: template.subject,
      description: template.description,
      variables: template.variables,
    })),
  });
});

/**
 * GET /api/admin/email-templates/:templateId
 * Get a specific template with HTML preview
 */
router.get("/email-templates/:templateId", requireAdmin, (req, res) => {
  const { templateId } = req.params;
  const templates = getAllTemplates();
  const template = templates.find((t) => t.id === templateId);

  if (!template) {
    return res.status(404).json({
      success: false,
      error: "Template not found",
    });
  }

  // Get dummy data for this template
  const dummyData = getDummyDataForTemplate(templateId);

  // Render template with dummy data
  const { subject, html, text } = renderTemplate(template, dummyData);

  res.json({
    success: true,
    data: {
      id: template.id,
      name: template.name,
      subject: template.subject,
      description: template.description,
      variables: template.variables,
      preview: {
        subject,
        html,
        text,
        dummyData,
      },
    },
  });
});

/**
 * POST /api/admin/email-templates/:templateId/preview
 * Preview a template with custom variables
 */
router.post("/email-templates/:templateId/preview", requireAdmin, (req, res) => {
  const { templateId } = req.params;
  const { variables } = req.body;

  const templates = getAllTemplates();
  const template = templates.find((t) => t.id === templateId);

  if (!template) {
    return res.status(404).json({
      success: false,
      error: "Template not found",
    });
  }

  // Render template with provided variables
  const { subject, html, text } = renderTemplate(template, variables || {});

  res.json({
    success: true,
    data: {
      id: template.id,
      name: template.name,
      preview: {
        subject,
        html,
        text,
        variables: variables || {},
      },
    },
  });
});

export default router;
