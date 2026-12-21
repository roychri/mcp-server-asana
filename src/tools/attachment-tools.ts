import { Tool } from "@modelcontextprotocol/sdk/types.js";

export const getAttachmentsForObjectTool: Tool = {
  name: "asana_get_attachments_for_object",
  description: "List the attachments on an Asana task, project or project brief. Returns each attachment's GID, name, size, host and URLs. Use asana_download_attachment with an attachment GID to save its file locally.",
  inputSchema: {
    type: "object",
    properties: {
      parent_gid: {
        type: "string",
        description: "The GID of the task, project or project brief whose attachments to list"
      },
      opt_fields: {
        type: "string",
        description: "Comma-separated list of optional fields to include (default: name,resource_subtype,host,size,created_at,download_url,view_url,permanent_url)"
      }
    },
    required: ["parent_gid"]
  }
};

export const downloadAttachmentTool: Tool = {
  name: "asana_download_attachment",
  description: "Download an Asana attachment's file into the server's download directory (set by ASANA_DOWNLOAD_DIR, default ~/Downloads/asana-attachments) and return the saved path. Only files stored in Asana can be downloaded; for attachments hosted elsewhere (Google Drive, Dropbox, etc.) this returns their view URL instead. Existing files are never overwritten.",
  inputSchema: {
    type: "object",
    properties: {
      attachment_gid: {
        type: "string",
        description: "The GID of the attachment to download"
      }
    },
    required: ["attachment_gid"]
  }
};
