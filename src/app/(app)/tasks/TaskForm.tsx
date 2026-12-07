import { ActionForm, Field, Submit } from '@/components/ActionForm';
import { PRIORITIES, type Opt } from '@/lib/constants';
import { createTask } from './actions';
export function TaskForm({ projects, projectId, staff }: { projects?: Opt[]; projectId?: string; staff: Opt[] }) {
  return (
    <ActionForm action={createTask} className="grid gap-3 sm:grid-cols-2" resetOnSuccess>
      {projectId ? <input type="hidden" name="project_id" value={projectId} /> : <Field className="sm:col-span-2" name="project_id" label="Project" type="select" options={projects} blank="Select project" required />}
      <Field className="sm:col-span-2" name="title" label="Task" required />
      <Field name="assignee_id" label="Assignee" type="select" options={staff} blank="Unassigned" />
      <Field name="due_date" label="Due date" type="date" />
      <Field name="priority" label="Priority" type="select" options={PRIORITIES} defaultValue="medium" required />
      <Field className="sm:col-span-2" name="description" label="Description" type="textarea" />
      <div className="sm:col-span-2"><Submit>Add task</Submit></div>
    </ActionForm>
  );
}
