import Asana from 'asana';
import { open, mkdir, unlink } from 'fs/promises';
import os from 'os';
import path from 'path';

export class AsanaClientWrapper {
  private workspaces: any;
  private projects: any;
  private tasks: any;
  private stories: any;
  private projectStatuses: any;
  private tags: any;
  private customFieldSettings: any;
  private sections: any;
  private userTaskLists: any;
  private attachments: any;

  constructor(token: string) {
    const client = Asana.ApiClient.instance;
    client.authentications['token'].accessToken = token;

    // Initialize API instances
    this.workspaces = new Asana.WorkspacesApi();
    this.projects = new Asana.ProjectsApi();
    this.tasks = new Asana.TasksApi();
    this.stories = new Asana.StoriesApi();
    this.projectStatuses = new Asana.ProjectStatusesApi();
    this.tags = new Asana.TagsApi();
    this.customFieldSettings = new Asana.CustomFieldSettingsApi();
    this.sections = new Asana.SectionsApi();
    this.userTaskLists = new Asana.UserTaskListsApi();
    this.attachments = new Asana.AttachmentsApi();
  }

  async listWorkspaces(opts: any = {}) {
    const response = await this.workspaces.getWorkspaces(opts);
    return response.data;
  }

  async getMyTasks(workspace: string, opts: any = {}) {
    // Get the user task list for the authenticated user
    const userTaskListResponse = await this.userTaskLists.getUserTaskListForUser('me', workspace);
    const userTaskListGid = userTaskListResponse.data.gid;

    // Get tasks from the user task list
    const taskOpts: any = {};
    if (opts.completed_since) taskOpts.completed_since = opts.completed_since;
    if (opts.opt_fields) taskOpts.opt_fields = opts.opt_fields;

    const response = await this.tasks.getTasksForUserTaskList(userTaskListGid, taskOpts);
    return response.data;
  }

  async searchProjects(workspace: string, namePattern: string, archived: boolean = false, opts: any = {}) {
    const MAX_PAGES = 50;
    let allProjects: any[] = [];
    let response = await this.projects.getProjectsForWorkspace(workspace, { archived, limit: 100, ...opts });
    if (response.data) allProjects.push(...response.data);
    let pages = 1;
    while (response._response?.next_page && pages < MAX_PAGES) {
      response = await response.nextPage();
      if (response.data) allProjects.push(...response.data);
      pages++;
    }
    const pattern = new RegExp(namePattern, 'i');
    return allProjects.filter((project: any) => pattern.test(project.name));
  }

  async searchTasks(workspace: string, searchOpts: any = {}) {
    // Extract known parameters
    const {
      text,
      resource_subtype,
      completed,
      is_subtask,
      has_attachment,
      is_blocked,
      is_blocking,
      sort_by,
      sort_ascending,
      opt_fields,
      ...otherOpts
    } = searchOpts;

    // Build search parameters
    const searchParams: any = {
      ...otherOpts // Include any additional filter parameters
    };

    // Map underscore parameter names to dot-notation for Asana API
    // (e.g., sections_all -> sections.all)
    const keyMappings: { [key: string]: string } = {
      portfolios_any: 'portfolios.any',
      assignee_any: 'assignee.any',
      assignee_not: 'assignee.not',
      projects_any: 'projects.any',
      projects_not: 'projects.not',
      projects_all: 'projects.all',
      sections_any: 'sections.any',
      sections_not: 'sections.not',
      sections_all: 'sections.all',
      tags_any: 'tags.any',
      tags_not: 'tags.not',
      tags_all: 'tags.all',
      teams_any: 'teams.any',
      followers_any: 'followers.any',
      followers_not: 'followers.not',
      created_by_any: 'created_by.any',
      created_by_not: 'created_by.not',
      assigned_by_any: 'assigned_by.any',
      assigned_by_not: 'assigned_by.not',
      liked_by_not: 'liked_by.not',
      commented_on_by_not: 'commented_on_by.not',
      due_on_before: 'due_on.before',
      due_on_after: 'due_on.after',
      due_at_before: 'due_at.before',
      due_at_after: 'due_at.after',
      start_on_before: 'start_on.before',
      start_on_after: 'start_on.after',
      created_on_before: 'created_on.before',
      created_on_after: 'created_on.after',
      created_at_before: 'created_at.before',
      created_at_after: 'created_at.after',
      completed_on_before: 'completed_on.before',
      completed_on_after: 'completed_on.after',
      completed_at_before: 'completed_at.before',
      completed_at_after: 'completed_at.after',
      modified_on_before: 'modified_on.before',
      modified_on_after: 'modified_on.after',
      modified_at_before: 'modified_at.before',
      modified_at_after: 'modified_at.after',
    };

    for (const [underscoreKey, dotKey] of Object.entries(keyMappings)) {
      if (searchParams[underscoreKey] !== undefined) {
        searchParams[dotKey] = searchParams[underscoreKey];
        delete searchParams[underscoreKey];
      }
    }

    // Handle custom fields if provided
    if (searchOpts.custom_fields) {
      if ( typeof searchOpts.custom_fields == "string" ) {
        try {
          searchOpts.custom_fields = JSON.parse( searchOpts.custom_fields );
        } catch ( err ) {
          if (err instanceof Error) {
            err.message = "custom_fields must be a JSON object : " + err.message;
          }
          throw err;
        }
      }
      Object.entries(searchOpts.custom_fields).forEach(([key, value]) => {
        searchParams[`custom_fields.${key}`] = value;
      });
      delete searchParams.custom_fields; // Remove the custom_fields object since we've processed it
    }

    // Add optional parameters if provided
    if (text) searchParams.text = text;
    if (resource_subtype) searchParams.resource_subtype = resource_subtype;
    if (completed !== undefined) searchParams.completed = completed;
    if (is_subtask !== undefined) searchParams.is_subtask = is_subtask;
    if (has_attachment !== undefined) searchParams.has_attachment = has_attachment;
    if (is_blocked !== undefined) searchParams.is_blocked = is_blocked;
    if (is_blocking !== undefined) searchParams.is_blocking = is_blocking;
    if (sort_by) searchParams.sort_by = sort_by;
    if (sort_ascending !== undefined) searchParams.sort_ascending = sort_ascending;
    if (opt_fields) searchParams.opt_fields = opt_fields;

    const response = await this.tasks.searchTasksForWorkspace(workspace, searchParams);

    // Transform the response to simplify custom fields if present
    const transformedData = response.data.map((task: any) => {
      if (!task.custom_fields) return task;

      return {
        ...task,
        custom_fields: task.custom_fields.reduce((acc: any, field: any) => {
          const key = `${field.name} (${field.gid})`;
          let value = field.display_value;

          // For enum fields with a value, include the enum option GID
          if (field.type === 'enum' && field.enum_value) {
            value = `${field.display_value} (${field.enum_value.gid})`;
          }

          acc[key] = value;
          return acc;
        }, {})
      };
    });

    return transformedData;
  }

  async getTask(taskId: string, opts: any = {}) {
    const response = await this.tasks.getTask(taskId, opts);
    return response.data;
  }

  async createTask(projectId: string, data: any) {
    // Ensure projects array includes the projectId
    const projects = data.projects || [];
    if (!projects.includes(projectId)) {
      projects.push(projectId);
    }

    const taskData = {
      data: {
        ...data,
        projects,
        // Handle resource_subtype if provided
        resource_subtype: data.resource_subtype || 'default_task',
        // Handle custom_fields if provided
        custom_fields: data.custom_fields || {}
      }
    };
    const response = await this.tasks.createTask(taskData);
    return response.data;
  }

  async getStoriesForTask(taskId: string, opts: any = {}) {
    const response = await this.stories.getStoriesForTask(taskId, opts);
    return response.data;
  }

  async updateTask(taskId: string, data: any) {
    const body = {
      data: {
        ...data,
        // Handle resource_subtype if provided
        resource_subtype: data.resource_subtype || undefined,
        // Handle custom_fields if provided
        custom_fields: data.custom_fields || undefined
      }
    };
    const opts = {};
    const response = await this.tasks.updateTask(body, taskId, opts);
    return response.data;
  }

  async getProject(projectId: string, opts: any = {}) {
    // Only include opts if opt_fields was actually provided
    const options = opts.opt_fields ? opts : {};
    const response = await this.projects.getProject(projectId, options);
    return response.data;
  }

  async getProjectCustomFieldSettings(projectId: string, opts: any = {}) {
    try {
      const options = {
        limit: 100,
        opt_fields: opts.opt_fields || "custom_field,custom_field.name,custom_field.gid,custom_field.resource_type,custom_field.type,custom_field.description,custom_field.enum_options,custom_field.enum_options.name,custom_field.enum_options.gid,custom_field.enum_options.enabled"
      };

      const response = await this.customFieldSettings.getCustomFieldSettingsForProject(projectId, options);
      return response.data;
    } catch (error) {
      console.error(`Error fetching custom field settings for project ${projectId}:`, error);
      return [];
    }
  }

  async getProjectTaskCounts(projectId: string, opts: any = {}) {
    // Only include opts if opt_fields was actually provided
    const options = opts.opt_fields ? opts : {};
    const response = await this.projects.getTaskCountsForProject(projectId, options);
    return response.data;
  }

  async getProjectSections(projectId: string, opts: any = {}) {
    // Only include opts if opt_fields was actually provided
    const options = opts.opt_fields ? opts : {};
    const response = await this.sections.getSectionsForProject(projectId, options);
    return response.data;
  }

  async createProject(data: any, opts: any = {}) {
    const options = opts.opt_fields ? opts : {};
    const body = { data };
    const response = await this.projects.createProject(body, options);
    return response.data;
  }

  async createTaskStory(taskId: string, text: string | null = null, opts: any = {}, html_text: string | null = null) {
    const options = opts.opt_fields ? opts : {};
    const data: any = {};

    if (text) {
      data.text = text;
    } else if (html_text) {
      data.html_text = html_text;
    } else {
      throw new Error("Either text or html_text must be provided");
    }

    const body = { data };
    const response = await this.stories.createStoryForTask(body, taskId, options);
    return response.data;
  }

  async addTaskDependencies(taskId: string, dependencies: string[]) {
    const body = {
      data: {
        dependencies: dependencies
      }
    };
    const response = await this.tasks.addDependenciesForTask(body, taskId);
    return response.data;
  }

  async addTaskDependents(taskId: string, dependents: string[]) {
    const body = {
      data: {
        dependents: dependents
      }
    };
    const response = await this.tasks.addDependentsForTask(body, taskId);
    return response.data;
  }

  async getSubtasksForTask(taskId: string, opts: any = {}) {
    const response = await this.tasks.getSubtasksForTask(taskId, opts);
    return response.data;
  }

  async createSubtask(parentTaskId: string, data: any, opts: any = {}) {
    const taskData = {
      data: {
        ...data
      }
    };
    const response = await this.tasks.createSubtaskForTask(taskData, parentTaskId, opts);
    return response.data;
  }

  async setParentForTask(data: any, taskId: string, opts: any = {}) {
    const response = await this.tasks.setParentForTask({ data }, taskId, opts);
    return response.data;
  }

  async getProjectStatus(statusId: string, opts: any = {}) {
    const response = await this.projectStatuses.getProjectStatus(statusId, opts);
    return response.data;
  }

  async getProjectStatusesForProject(projectId: string, opts: any = {}) {
    const response = await this.projectStatuses.getProjectStatusesForProject(projectId, opts);
    return response.data;
  }

  async createProjectStatus(projectId: string, data: any) {
    const body = { data };
    const response = await this.projectStatuses.createProjectStatusForProject(body, projectId);
    return response.data;
  }

  async deleteProjectStatus(statusId: string) {
    const response = await this.projectStatuses.deleteProjectStatus(statusId);
    return response.data;
  }

  async getMultipleTasksByGid(taskIds: string[], opts: any = {}) {
    if (taskIds.length > 25) {
      throw new Error("Maximum of 25 task IDs allowed");
    }

    // Use Promise.all to fetch tasks in parallel
    const tasks = await Promise.all(
      taskIds.map(taskId => this.getTask(taskId, opts))
    );

    return tasks;
  }

  async getTasksForTag(tag_gid: string, opts: any = {}) {
    const response = await this.tasks.getTasksForTag(tag_gid, opts);
    return response.data;
  }

  async getTagsForWorkspace(workspace_gid: string, opts: any = {}) {
    const response = await this.tags.getTagsForWorkspace(workspace_gid, opts);
    return response.data;
  }

  async getTag(tag_gid: string, opts: any = {}) {
    const response = await this.tags.getTag(tag_gid, opts);
    return response.data;
  }

  async getTagsForTask(task_gid: string, opts: any = {}) {
    const response = await this.tags.getTagsForTask(task_gid, opts);
    return response.data;
  }

  async updateTag(tag_gid: string, data: any, opts: any = {}) {
    const body = { data };
    const response = await this.tags.updateTag(body, tag_gid, opts);
    return response.data;
  }

  async deleteTag(tag_gid: string) {
    const response = await this.tags.deleteTag(tag_gid);
    return response.data;
  }

  async createTagForWorkspace(workspace_gid: string, data: any, opts: any = {}) {
    const body = { data };
    const response = await this.tags.createTagForWorkspace(body, workspace_gid, opts);
    return response.data;
  }

  async addTagToTask(task_gid: string, tag_gid: string) {
    const body = {
      data: {
        tag: tag_gid
      }
    };
    const response = await this.tasks.addTagForTask(body, task_gid);
    return response.data;
  }

  async removeTagFromTask(task_gid: string, tag_gid: string) {
    const body = {
      data: {
        tag: tag_gid
      }
    };
    const response = await this.tasks.removeTagForTask(body, task_gid);
    return response.data;
  }

  async addProjectToTask(taskId: string, projectId: string, data: any = {}) {
    const body: any = {
      data: {
        project: projectId
      }
    };

    // Add optional positioning parameters if provided
    if (data.section) {
      body.data.section = data.section;
    }
    if (data.insert_after) {
      body.data.insert_after = data.insert_after;
    }
    if (data.insert_before) {
      body.data.insert_before = data.insert_before;
    }

    const response = await this.tasks.addProjectForTask(body, taskId);
    return response.data;
  }

  async removeProjectFromTask(taskId: string, projectId: string) {
    const body = {
      data: {
        project: projectId
      }
    };
    const response = await this.tasks.removeProjectForTask(body, taskId);
    return response.data;
  }

  async deleteTask(taskId: string) {
    const response = await this.tasks.deleteTask(taskId);
    return response.data;
  }

  async getTasksForProject(projectId: string, opts: any = {}) {
    const response = await this.tasks.getTasksForProject(projectId, opts);
    return response.data;
  }

  async createSection(projectId: string, data: { name: string }, opts: any = {}) {
    const options: any = { body: { data } };
    if (opts.opt_fields) options.opt_fields = opts.opt_fields;
    const response = await this.sections.createSectionForProject(projectId, options);
    return response.data;
  }

  async updateSection(sectionId: string, data: { name: string }, opts: any = {}) {
    const options: any = { body: { data } };
    if (opts.opt_fields) options.opt_fields = opts.opt_fields;
    const response = await this.sections.updateSection(sectionId, options);
    return response.data;
  }

  async deleteSection(sectionId: string) {
    const response = await this.sections.deleteSection(sectionId);
    return response.data;
  }

  async addTaskToSection(sectionId: string, taskId: string, insertBefore?: string, insertAfter?: string) {
    const data: any = { task: taskId };
    if (insertBefore) data.insert_before = insertBefore;
    if (insertAfter) data.insert_after = insertAfter;
    const response = await this.sections.addTaskForSection(sectionId, { body: { data } });
    return response.data;
  }

  async updateProject(projectId: string, data: any, opts: any = {}) {
    const options = opts.opt_fields ? opts : {};
    const body = { data };
    const response = await this.projects.updateProject(body, projectId, options);
    return response.data;
  }

  async getAttachmentsForObject(parentId: string, opts: any = {}) {
    const options = {
      opt_fields: opts.opt_fields || 'name,resource_subtype,host,size,created_at,download_url,view_url,permanent_url'
    };
    const response = await this.attachments.getAttachmentsForObject(parentId, options);
    return response.data;
  }

  /**
   * Download an attachment's file into downloadDir.
   *
   * Safety measures, because the file name comes from Asana (and so from
   * anyone who can attach a file to a task you can see):
   * - the destination directory is fixed by server config, never by the caller;
   * - the file name is reduced to a single safe path component, so it cannot
   *   escape downloadDir;
   * - existing files are never overwritten (a numbered suffix is added);
   * - only https URLs are fetched, and the Asana token is NOT sent with the
   *   request (download_url is a short-lived pre-signed URL);
   * - downloads larger than maxBytes are aborted and the partial file removed.
   */
  async downloadAttachment(attachmentId: string, downloadDir: string, maxBytes: number) {
    const response = await this.attachments.getAttachment(attachmentId, {
      opt_fields: 'name,resource_subtype,host,size,download_url,view_url,permanent_url'
    });
    const attachment = response.data;

    if (!attachment.download_url) {
      return {
        downloaded: false,
        reason: `This attachment is hosted by "${attachment.host}" and has no Asana download URL; open it via view_url instead.`,
        attachment_gid: attachmentId,
        name: attachment.name,
        host: attachment.host,
        view_url: attachment.view_url,
        permanent_url: attachment.permanent_url,
      };
    }

    const url = new URL(attachment.download_url);
    if (url.protocol !== 'https:') {
      throw new Error(`Refusing to download attachment over non-HTTPS URL (${url.protocol})`);
    }
    if (typeof attachment.size === 'number' && attachment.size > maxBytes) {
      throw new Error(`Attachment is ${attachment.size} bytes, larger than the ${maxBytes}-byte limit (ASANA_MAX_DOWNLOAD_MB)`);
    }

    const dir = path.resolve(downloadDir);
    await mkdir(dir, { recursive: true });

    const res = await fetch(url, { signal: AbortSignal.timeout(5 * 60 * 1000) });
    if (!res.ok || !res.body) {
      throw new Error(`Failed to download attachment: HTTP ${res.status}`);
    }
    const declaredLength = Number(res.headers.get('content-length'));
    if (declaredLength > maxBytes) {
      throw new Error(`Attachment is ${declaredLength} bytes, larger than the ${maxBytes}-byte limit (ASANA_MAX_DOWNLOAD_MB)`);
    }

    const { handle, filePath } = await openUniqueFile(dir, safeFileName(attachment.name, attachmentId));
    let bytes = 0;
    let complete = false;
    try {
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        bytes += chunk.length;
        if (bytes > maxBytes) {
          throw new Error(`Download exceeded the ${maxBytes}-byte limit (ASANA_MAX_DOWNLOAD_MB); partial file removed`);
        }
        await handle.write(chunk);
      }
      complete = true;
    } finally {
      await handle.close();
      if (!complete) await unlink(filePath).catch(() => {});
    }

    return {
      downloaded: true,
      attachment_gid: attachmentId,
      name: attachment.name,
      file_path: filePath,
      bytes,
      content_type: res.headers.get('content-type'),
    };
  }
}

/** Expand a leading ~ in a configured path. */
export function expandHome(p: string): string {
  if (p === '~') return os.homedir();
  if (p.startsWith('~/')) return path.join(os.homedir(), p.slice(2));
  return p;
}

/** Reduce an untrusted attachment name to one safe file name component. */
export function safeFileName(name: unknown, fallbackId: string): string {
  let n = String(name ?? '')
    .replace(/[\x00-\x1f\x7f]/g, '')   // control characters
    .replace(/[\/\\<>:"|?*]/g, '_')   // path separators and characters invalid on Windows
    .trim()
    .replace(/^\.+/, (dots) => '_'.repeat(dots.length)); // no "..", no hidden files
  if (n.length > 200) {
    const ext = path.extname(n).slice(0, 20);
    n = n.slice(0, 200 - ext.length) + ext;
  }
  return n || `attachment-${fallbackId}`;
}

/** Create a new file in dir, adding " (1)", " (2)"... rather than overwriting. */
async function openUniqueFile(dir: string, fileName: string) {
  const ext = path.extname(fileName);
  const base = fileName.slice(0, fileName.length - ext.length);
  for (let i = 0; i < 1000; i++) {
    const candidate = path.join(dir, i === 0 ? fileName : `${base} (${i})${ext}`);
    if (path.dirname(candidate) !== dir) {
      throw new Error('Unsafe attachment file name');
    }
    try {
      const handle = await open(candidate, 'wx');
      return { handle, filePath: candidate };
    } catch (err: any) {
      if (err?.code !== 'EEXIST') throw err;
    }
  }
  throw new Error(`Could not find a free file name for ${fileName} in ${dir}`);
}
