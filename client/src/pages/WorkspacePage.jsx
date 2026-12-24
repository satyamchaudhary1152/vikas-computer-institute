import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowUpRight, BookOpen, CalendarClock, Check, CircleAlert, GraduationCap, Plus,
  RefreshCw, Search, ShieldCheck, Users, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import Phase2Page from './Phase2Page.jsx';

const pageConfig = {
  courses: { title: 'Courses', description: 'Create and maintain the institute course catalog.', endpoint: '/courses', fields: [['name', 'Course name'], ['description', 'Description', 'textarea'], ['duration', 'Duration', 'number'], ['durationUnit', 'Duration unit', 'select', ['days', 'weeks', 'months', 'years']], ['status', 'Status', 'select', ['active', 'inactive']]], columns: ['name', 'duration', 'durationUnit', 'status'], editable: true },
  subjects: { title: 'Subjects', description: 'Organize course subjects and their duration.', endpoint: '/subjects', fields: [['name', 'Subject name'], ['description', 'Description', 'textarea'], ['courseId', 'Course', 'dynamic', 'courses'], ['duration', 'Duration (optional)', 'number'], ['status', 'Status', 'select', ['active', 'inactive']]], columns: ['name', 'courseId', 'duration', 'status'], editable: true },
  batches: { title: 'Batches', description: 'Schedule course cohorts and manage their capacity.', endpoint: '/batches', fields: [['name', 'Batch name'], ['courseId', 'Course', 'dynamic', 'courses'], ['startDate', 'Start date', 'date'], ['endDate', 'End date', 'date'], ['startTime', 'Start time', 'time'], ['endTime', 'End time', 'time'], ['daysOfWeek', 'Class days (mon,tue,wed)', 'text'], ['capacity', 'Capacity', 'number'], ['status', 'Status', 'select', ['upcoming', 'active', 'completed', 'inactive']]], columns: ['name', 'courseId', 'daysOfWeek', 'startDate', 'startTime', 'capacity', 'status'], editable: true },
  enrollments: { title: 'Student admissions', description: 'Enroll active students in a course and batch.', endpoint: '/enrollments', fields: [['studentId', 'Student', 'dynamic', 'students'], ['courseId', 'Course', 'dynamic', 'courses'], ['batchId', 'Batch', 'dynamic', 'batches'], ['admissionDate', 'Admission date', 'date'], ['courseStartDate', 'Course start date', 'date'], ['expectedCompletionDate', 'Expected completion', 'date']], columns: ['studentId', 'courseId', 'batchId', 'admissionDate', 'status'], editable: false },
  'teacher-assignments': { title: 'Teaching assignments', description: 'Assign active teachers to a subject in its course batch.', endpoint: '/teacher-assignments', fields: [['teacherId', 'Teacher', 'dynamic', 'teachers'], ['batchId', 'Batch', 'dynamic', 'batches'], ['subjectId', 'Subject', 'dynamic', 'subjects']], columns: ['teacherId', 'batchId', 'subjectId', 'status'], editable: false },
  announcements: { title: 'Announcements & website content', description: 'Publish notices to selected roles and optionally limit them to specific batches.', endpoint: '/announcements', fields: [['title', 'Title'], ['body', 'Announcement', 'textarea'], ['targetRoles', 'Audience roles', 'multi-select', ['owner', 'admin', 'teacher', 'student']], ['batchIds', 'Limit to batches (optional)', 'dynamic-multi', 'announcementBatches'], ['isPublished', 'Publish to dashboards', 'checkbox']], columns: ['title', 'targetRoles', 'isPublished', 'createdAt'], editable: true },
  users: { title: 'People & credentials', description: 'Create and manage student and teacher sign-in accounts.', endpoint: '/users', fields: [['name', 'Full name'], ['loginId', 'Login ID'], ['password', 'Temporary password', 'password'], ['role', 'Account type', 'select', ['student', 'teacher', 'admin']], ['profile.phone', 'Phone (optional)'], ['profile.email', 'Email (optional)'], ['profile.address', 'Address (optional)'], ['profile.dateOfBirth', 'Date of birth', 'date'], ['profile.gender', 'Gender', 'select', ['female', 'male', 'non_binary', 'prefer_not_to_say']], ['profile.admissionDate', 'Admission date', 'date'], ['profile.qualification', 'Qualification', 'text'], ['profile.joiningDate', 'Joining date', 'date'], ['profile.profileImage', 'Profile image URL', 'url']], columns: ['name', 'loginId', 'role', 'isActive', 'createdAt'], editable: true },
};

const allowedPages = {
  owner: ['dashboard', 'courses', 'subjects', 'batches', 'enrollments', 'users', 'teacher-assignments', 'announcements', 'website-content', 'institute-settings', 'attendance', 'fees', 'materials', 'assignments', 'tests'],
  admin: ['dashboard', 'users', 'announcements', 'website-content'],
  teacher: ['dashboard', 'teacher-batches', 'teacher-students', 'my-record', 'attendance', 'fees', 'materials', 'assignments', 'tests'],
  student: ['dashboard', 'my-record', 'attendance', 'fees', 'materials', 'assignments', 'tests'],
};

function formatCell(value, key) {
  if (value === undefined || value === null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Active' : 'Inactive';
  if (key === 'daysOfWeek' && Array.isArray(value)) return value.join(', ');
  if (Array.isArray(value)) return value.length ? `${value.length} records` : '—';
  if (typeof value === 'object') {
    if (value.name) return value.name;
    if (value.title) return value.title;
    if (value._id) return value._id.slice(-7);
    return '—';
  }
  if (key?.toLowerCase().includes('date') || key === 'createdAt') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString();
  }
  return String(value);
}

function Field({ definition, value, onChange, options, managerRole }) {
  const [name, label, type, choices] = definition;
  const inputType = type || 'text';
  const shared = {
    name,
    required: !name.startsWith('profile.') && !['description', 'duration', 'status', 'isPublished', 'batchIds'].includes(name),
    value: value ?? '',
    onChange: (event) => onChange(name, event.target.value),
    className: 'mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-forest focus:ring-4 focus:ring-forest/10 dark:border-[#35483e] dark:bg-[#1a2721]',
  };
  if (inputType === 'checkbox') return <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(value)} onChange={(event) => onChange(name, event.target.checked)} className="h-4 w-4 accent-forest" />{label}</label>;
  if (inputType === 'textarea') return <label className="block text-sm font-medium">{label}<textarea {...shared} rows={3} /></label>;
  if (inputType === 'multi-select' || inputType === 'dynamic-multi') {
    const source = inputType === 'multi-select' ? choices : (options || []).map((option) => option.id);
    const permittedChoices = name === 'targetRoles' && managerRole === 'admin' ? source.filter((choice) => choice !== 'owner' && choice !== 'admin') : source;
    return <label className="block text-sm font-medium">{label}<select {...shared} multiple value={Array.isArray(value) ? value : []} onChange={(event) => onChange(name, [...event.target.selectedOptions].map((option) => option.value))} className={`${shared.className} min-h-28`}>{(inputType === 'multi-select' ? permittedChoices.map((choice) => ({ id: choice, name: choice })) : (options || [])).filter((option) => permittedChoices.includes(option.id)).map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}</select><span className="mt-1 block text-xs font-normal text-slate-500">Use Ctrl or Command to select multiple options.</span></label>;
  }
  if (inputType === 'select') {
    const permittedChoices = name === 'role' && managerRole === 'admin' ? choices.filter((choice) => choice !== 'admin') : choices;
    const values = permittedChoices.map((choice) => ({ id: choice, name: choice }));
    return <label className="block text-sm font-medium">{label}<select {...shared}><option value="">Select…</option>{values.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>;
  }
  if (type === 'dynamic') return <label className="block text-sm font-medium">{label}<select {...shared}><option value="">Select…</option>{(options || []).map((option) => <option key={option.id} value={option.id}>{option.name}{option.subtitle ? ` · ${option.subtitle}` : ''}</option>)}</select></label>;
  return <label className="block text-sm font-medium">{label}<input {...shared} type={inputType} min={inputType === 'number' ? '1' : undefined} /></label>;
}

function FormModal({ config, initial, options, managerRole, onClose, onSubmit, saving }) {
  const visibleFields = config.endpoint === '/users'
    ? config.fields.filter(([key]) => {
      if (initial && ['password', 'role'].includes(key)) return false;
      if (managerRole === 'admin' && key.startsWith('profile.')) return false;
      if (initial?.role === 'teacher' && ['profile.dateOfBirth', 'profile.gender', 'profile.admissionDate'].includes(key)) return false;
      if (initial?.role === 'student' && ['profile.qualification', 'profile.joiningDate'].includes(key)) return false;
      return true;
    })
    : config.fields;
  const [values, setValues] = useState(() => {
    const data = {};
    for (const [key] of visibleFields) {
      const current = initial?.[key];
      const fieldValue = key.startsWith('profile.') ? initial?.profile?.[key.slice('profile.'.length)] : current;
      const fieldType = config.fields.find(([fieldName]) => fieldName === key)?.[2];
      data[key] = Array.isArray(fieldValue) ? (['multi-select', 'dynamic-multi'].includes(fieldType) ? fieldValue.map((value) => String(value?._id || value)) : fieldValue.join(',')) : fieldValue && typeof fieldValue === 'object' && fieldValue._id ? fieldValue._id : fieldValue;
      if (key === 'targetRoles' && data[key] === undefined) data[key] = ['teacher', 'student'];
      if (config.fields.find(([fieldName]) => fieldName === key)?.[2] === 'date' && data[key]) data[key] = new Date(data[key]).toISOString().slice(0, 10);
      if (key === 'isPublished' && data[key] === undefined) data[key] = false;
    }
    return data;
  });

  function updateField(key, value) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    const body = {};
    for (const [key, value] of Object.entries(values)) {
      if (value === '' || value === undefined) continue;
      if (key.startsWith('profile.')) {
        body.profile = body.profile || {};
        body.profile[key.slice('profile.'.length)] = value;
        continue;
      }
      if (key === 'daysOfWeek') {
        body[key] = String(value).split(',').map((day) => day.trim().toLowerCase()).filter(Boolean);
        continue;
      }
      const field = config.fields.find(([fieldName]) => fieldName === key);
      if (field?.[2] === 'number') body[key] = Number(value);
      else if (field?.[2] === 'checkbox') body[key] = Boolean(value);
      else if (['multi-select', 'dynamic-multi'].includes(field?.[2])) body[key] = value;
      else body[key] = value;
    }
    await onSubmit(body);
  }

  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/45 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <form onSubmit={submit} className="surface my-6 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-7 dark:bg-[#1a2721]">
      <div className="mb-5 flex items-start justify-between"><div><h2 className="text-xl font-semibold">{initial ? 'Update record' : 'Create record'}</h2><p className="mt-1 text-sm text-slate-500">{config.title}</p></div><button type="button" onClick={onClose} aria-label="Close dialog" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-[#26372f]"><X size={18} /></button></div>
      <div className="grid gap-4 sm:grid-cols-2">{visibleFields.map((field) => <div key={field[0]} className={field[2] === 'textarea' ? 'sm:col-span-2' : ''}><Field definition={field} value={values[field[0]]} onChange={updateField} managerRole={managerRole} options={options[field[3]]} /></div>)}</div>
      <div className="mt-6 flex justify-end gap-2"><button type="button" onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm font-medium text-slate-500 hover:bg-slate-100 dark:hover:bg-[#26372f]">Cancel</button><button disabled={saving} className="rounded-xl bg-forest px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{saving ? 'Saving…' : initial ? 'Save changes' : 'Create'}</button></div>
    </form>
  </div>;
}

function StatCard({ label, value, icon: Icon, hint }) {
  return <div className="surface rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:bg-[#1a2721]">
    <div className="flex items-start justify-between"><div><p className="text-sm text-slate-500 dark:text-slate-400">{label}</p><p className="mt-2 text-3xl font-semibold tracking-tight">{value ?? '—'}</p></div><div className="rounded-xl bg-[#eef4e4] p-2.5 text-forest"><Icon size={19} /></div></div>
    {hint && <p className="mt-3 text-xs text-slate-400">{hint}</p>}
  </div>;
}

function Dashboard({ role }) {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(() => {
    setLoading(true);
    api.get('/dashboard').then(({ data: result }) => setData(result.data)).catch((requestError) => setError(requestError.response?.data?.error || 'Dashboard data could not be loaded')).finally(() => setLoading(false));
  }, []);
  useEffect(refresh, [refresh]);

  const heading = {
    owner: ['Institute overview', 'A clear view of your courses, people and current batches.'],
    admin: ['Account administration', 'Manage access and keep institute information up to date.'],
    teacher: ['Your teaching workspace', 'Your assigned classes and the people learning with you.'],
    student: ['Welcome to your learning space', 'Your current course information and institute updates.'],
  }[role];
  if (loading) return <LoadingPage />;
  if (error) return <ErrorState message={error} retry={refresh} />;

  const totals = data?.totals || {};
  const announcements = data?.announcements || [];
  return <div>
    <PageHeading eyebrow={`${role} dashboard`} title={heading[0]} description={`${heading[1]} Welcome, ${user.name.split(' ')[0]}.`} />
    {role === 'owner' && <>
      <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Active students" value={totals.students} icon={Users} />
        <StatCard label="Active teachers" value={totals.teachers} icon={GraduationCap} />
        <StatCard label="Active courses" value={totals.courses} icon={BookOpen} />
        <StatCard label="Subjects" value={totals.subjects} icon={BookOpen} />
        <StatCard label="Batches" value={totals.batches} icon={CalendarClock} />
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Attendance records today" value={data.phase2?.attendanceToday} icon={CalendarClock} />
        <StatCard label="Outstanding fees" value={`₹${Number(data.phase2?.fees?.balance || 0).toFixed(2)}`} icon={CircleAlert} />
        <StatCard label="Open assignments" value={data.phase2?.openAssignments} icon={BookOpen} />
        <StatCard label="Upcoming tests" value={data.phase2?.upcomingTests} icon={ShieldCheck} />
      </div>
      <section className="mt-7 grid gap-5 xl:grid-cols-2">
        <DataPanel title="Recent admissions" link="/owner/enrollments" linkLabel="Manage admissions" rows={data.recentAdmissions} fields={['studentId', 'courseId', 'batchId', 'admissionDate']} empty="Admissions will appear here after students are enrolled." />
        <DataPanel title="Active batches" link="/owner/batches" linkLabel="View batches" rows={data.activeBatches} fields={['name', 'courseId', 'startDate', 'status']} empty="No active batches yet." />
      </section>
      <section className="mt-5"><DataPanel title="Recent administrative activity" rows={data.recentActivity} fields={['actorId', 'action', 'targetType', 'createdAt']} empty="Administrative actions will appear here." /></section>
      <QuickActions role={role} />
    </>}
    {role === 'admin' && <>
      <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Students" value={totals.students} icon={Users} />
        <StatCard label="Teachers" value={totals.teachers} icon={GraduationCap} />
        <StatCard label="Active accounts" value={totals.activeUsers} icon={ShieldCheck} />
        <StatCard label="Inactive accounts" value={totals.inactiveUsers} icon={CircleAlert} />
      </div>
      <section className="mt-7"><DataPanel title="Recently created accounts" link="/admin/users" linkLabel="Manage credentials" rows={data.recentUsers} fields={['name', 'loginId', 'role', 'isActive']} empty="New accounts will appear here." /></section>
      <QuickActions role={role} />
    </>}
    {role === 'teacher' && <>
      <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label="Assigned subjects" value={data.assignments?.length || 0} icon={BookOpen} />
        <StatCard label="Students in assigned batches" value={data.studentCount} icon={Users} />
        <StatCard label="Today's classes" value={data.todaySchedule?.length || 0} icon={CalendarClock} hint="Based on your active batch days and times." />
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <StatCard label="Attendance records today" value={data.phase2?.attendanceToday} icon={CalendarClock} />
        <StatCard label="Open assignments" value={data.phase2?.openAssignments} icon={BookOpen} />
        <StatCard label="Upcoming tests" value={data.phase2?.upcomingTests} icon={ShieldCheck} />
      </div>
      <section className="mt-7 grid gap-5 xl:grid-cols-2"><DataPanel title="Today's schedule" rows={data.todaySchedule} fields={['batchId', 'subjectId', 'assignedAt']} empty="No active assigned classes match today's batch schedule." /><DataPanel title="Your assignments" link="/teacher/teacher-batches" linkLabel="All assignments" rows={data.assignments} fields={['batchId', 'subjectId', 'assignedAt']} empty="No batches have been assigned yet." /><DataPanel title="Institute announcements" rows={announcements} fields={['title', 'body', 'createdAt']} empty="No recent announcements." /></section>
      <QuickActions role={role} />
    </>}
    {role === 'student' && <>
      <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Attendance" value={`${data.phase2?.attendance?.percentage || 0}%`} icon={CalendarClock} hint={`${data.phase2?.attendance?.recorded || 0} records`} />
        <StatCard label="Fee balance" value={`₹${Number(data.phase2?.feeBalance || 0).toFixed(2)}`} icon={CircleAlert} />
        <StatCard label="Pending assignments" value={data.phase2?.pendingAssignments || 0} icon={BookOpen} />
        <StatCard label="Available tests" value={data.phase2?.availableTests || 0} icon={ShieldCheck} />
      </div>
      <div className="mt-7 grid gap-5 lg:grid-cols-[1.25fr_.75fr]">
        <section className="surface rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:bg-[#1a2721]">
          <div className="flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-xl bg-[#eef4e4] text-forest"><BookOpen size={20} /></div><div><h2 className="font-semibold">{data.enrollment?.courseId?.name || 'Your course'}</h2><p className="text-sm text-slate-500">{data.enrollment?.batchId?.name || 'No active batch'}</p></div></div>
          <div className="mt-5 grid gap-3 sm:grid-cols-3"><Info label="Phone" value={data.profile?.phone} /><Info label="Email" value={data.profile?.email} /><Info label="Admission date" value={formatCell(data.profile?.admissionDate, 'admissionDate')} /></div>
          {data.enrollment ? <div className="mt-6 grid gap-3 sm:grid-cols-2"><Info label="Course begins" value={formatCell(data.enrollment.courseStartDate, 'date')} /><Info label="Expected completion" value={formatCell(data.enrollment.expectedCompletionDate, 'date')} /><Info label="Batch timing" value={`${data.enrollment.batchId.startTime} – ${data.enrollment.batchId.endTime}`} /><Info label="Batch status" value={data.enrollment.batchId.status} /></div> : <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-500 dark:bg-[#223129]">Your enrollment details will appear here when the institute completes your admission.</p>}
          <div className="mt-6 border-t border-slate-100 pt-5 dark:border-[#2b3b33]"><h3 className="text-sm font-semibold">Subjects & teachers</h3>{data.assignments?.length ? <div className="mt-3 space-y-2">{data.assignments.map((entry) => <div key={entry._id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5 text-sm dark:bg-[#223129]"><span>{entry.subjectId?.name}</span><span className="text-slate-500">{entry.teacherId?.name}</span></div>)}</div> : <p className="mt-2 text-sm text-slate-500">Assignments will appear here once they are added.</p>}</div>
        </section>
        <DataPanel title="Institute announcements" rows={announcements} fields={['title', 'body', 'createdAt']} empty="No recent announcements." />
      </div>
      <QuickActions role={role} />
    </>}
  </div>;
}

function Info({ label, value }) {
  return <div className="min-w-0 rounded-xl bg-slate-50 p-3 dark:bg-[#223129]"><p className="text-xs text-slate-500">{label}</p><p className={`mt-1 text-sm font-medium capitalize ${label === 'Email' ? 'break-all' : ''}`}>{value || '—'}</p></div>;
}

function PageHeading({ eyebrow, title, description, action }) {
  return <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-forest">{eyebrow}</p><h1 className="mt-2 text-2xl font-semibold tracking-tight md:text-3xl">{title}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500 dark:text-slate-400">{description}</p></div>{action}</div>;
}

function DataPanel({ title, link, linkLabel, rows = [], fields, empty }) {
  return <div className="surface overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card dark:bg-[#1a2721]">
    <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-[#2b3b33]"><h2 className="font-semibold">{title}</h2>{link && <Link className="flex items-center gap-1 text-xs font-semibold text-forest hover:underline dark:text-lime" to={link}>{linkLabel}<ArrowUpRight size={14} /></Link>}</div>
    {rows.length ? <div className="divide-y divide-slate-100 dark:divide-[#2b3b33]">{rows.slice(0, 6).map((row, index) => <div key={row._id || index} className="grid grid-cols-2 gap-3 px-5 py-3.5 text-sm sm:grid-cols-4">{fields.map((field) => <div key={field} className="min-w-0"><p className="truncate font-medium">{formatCell(row[field], field)}</p><p className="mt-0.5 text-[11px] capitalize text-slate-400">{field.replace(/([A-Z])/g, ' $1')}</p></div>)}</div>)}</div> : <div className="px-5 py-10 text-center text-sm text-slate-500">{empty}</div>}
  </div>;
}

function QuickActions({ role }) {
  const actions = {
    owner: [['/owner/courses', 'Add a course'], ['/owner/users', 'Create an account'], ['/owner/enrollments', 'Admit a student'], ['/owner/teacher-assignments', 'Assign a teacher'], ['/owner/attendance', 'Review attendance'], ['/owner/fees', 'Manage fees'], ['/owner/materials', 'Share study material'], ['/owner/assignments', 'Review assignments'], ['/owner/tests', 'Review tests']],
    admin: [['/admin/users', 'Manage credentials'], ['/admin/announcements', 'Create announcement']],
    teacher: [['/teacher/teacher-batches', 'View my batches'], ['/teacher/teacher-students', 'View my students'], ['/teacher/attendance', 'Mark attendance'], ['/teacher/fees', 'Record payment'], ['/teacher/materials', 'Study materials'], ['/teacher/assignments', 'Assignments'], ['/teacher/tests', 'MCQ tests']],
    student: [['/student/my-record', 'View my profile'], ['/student/attendance', 'My attendance'], ['/student/fees', 'My fees'], ['/student/materials', 'Study materials'], ['/student/assignments', 'Assignments'], ['/student/tests', 'MCQ tests']],
  }[role];
  return <section className="mt-7"><h2 className="mb-3 text-sm font-semibold">Quick actions</h2><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{actions.map(([href, label]) => <Link key={href} to={href} className="surface flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium shadow-card hover:border-forest/40 dark:bg-[#1a2721]"><span>{label}</span><ArrowUpRight size={16} className="text-forest" /></Link>)}</div></section>;
}

function LoadingPage() {
  return <div role="status" className="space-y-5"><div className="h-7 w-48 animate-pulse rounded bg-slate-200 dark:bg-[#2b3b33]" /><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[1, 2, 3, 4].map((item) => <div key={item} className="h-28 animate-pulse rounded-2xl bg-slate-200 dark:bg-[#2b3b33]" />)}</div><span className="sr-only">Loading workspace…</span></div>;
}

function ErrorState({ message, retry }) {
  return <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800"><p>{message}</p><button onClick={retry} className="mt-3 flex items-center gap-2 font-semibold"><RefreshCw size={15} />Try again</button></div>;
}

function ResourcePage({ role, section }) {
  const config = pageConfig[section];
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [options, setOptions] = useState({});
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetToken, setResetToken] = useState('');

  const load = useCallback(async () => {
    if (!config) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get(`${config.endpoint}?limit=50${search ? `&search=${encodeURIComponent(search)}` : ''}`);
      setRows(data.data);
      const needs = [...new Set(config.fields.filter((field) => ['dynamic', 'dynamic-multi'].includes(field[2])).map((field) => field[3]))];
      const next = {};
      await Promise.all(needs.map(async (type) => {
        const path = type === 'announcementBatches' ? '/announcements/target-batches' : type === 'courses' ? '/courses?limit=100' : type === 'batches' ? '/batches?limit=100' : type === 'subjects' ? '/subjects?limit=100' : `/users?limit=100&role=${type.slice(0, -1)}`;
        const response = await api.get(path);
        next[type] = response.data.data.map((record) => ({ id: record._id || record.id, name: record.name, subtitle: record.courseId?.name }));
      }));
      setOptions(next);
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Records could not be loaded');
    } finally { setLoading(false); }
  }, [config, role, search, section]);

  useEffect(() => { load(); }, [load]);
  const canCreate = section !== 'users' || ['owner', 'admin'].includes(role);
  const fields = config.columns;

  async function saveRecord(body) {
    setSaving(true);
    setError('');
    try {
      if (modal.initial) await api.patch(`${config.endpoint}/${modal.initial._id}`, body);
      else await api.post(config.endpoint, body);
      setModal(null);
      setMessage(modal.initial ? 'Changes saved.' : 'Record created.');
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Record could not be saved');
    } finally { setSaving(false); }
  }

  async function toggleActive(record) {
    setError('');
    try {
      if (section === 'users') await api.patch(`/users/${record._id}`, { isActive: !record.isActive });
      else if (section === 'courses' || section === 'subjects' || section === 'batches') await api.patch(`${config.endpoint}/${record._id}`, { status: record.status === 'inactive' ? (section === 'batches' ? 'upcoming' : 'active') : 'inactive' });
      else if (section === 'announcements') await api.patch(`${config.endpoint}/${record._id}`, { isPublished: !record.isPublished });
      else if (section === 'teacher-assignments') await api.patch(`${config.endpoint}/${record._id}`, { status: record.status === 'inactive' ? 'active' : 'inactive' });
      else if (section === 'enrollments') await api.patch(`${config.endpoint}/${record._id}`, { status: record.status === 'active' ? 'withdrawn' : 'active' });
      else return;
      setMessage('Record status updated.');
      await load();
    } catch (requestError) { setError(requestError.response?.data?.error || 'Status could not be updated'); }
  }

  async function issueReset(record) {
    setError('');
    try {
      const { data } = await api.post(`/users/${record._id}/reset-password`);
      setResetToken(data.data.resetToken);
    } catch (requestError) { setError(requestError.response?.data?.error || 'Password reset could not be issued'); }
  }

  if (!config) return <SpecialPage role={role} section={section} />;
  return <div>
    <PageHeading eyebrow={`${role} workspace`} title={config.title} description={config.description} action={canCreate && <button onClick={() => { setMessage(''); setModal({ initial: null }); }} className="flex items-center justify-center gap-2 rounded-xl bg-forest px-4 py-2.5 text-sm font-semibold text-white"><Plus size={17} />Create new</button>} />
    {message && <div role="status" className="mt-5 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><span className="flex items-center gap-2"><Check size={16} />{message}</span><button aria-label="Dismiss" onClick={() => setMessage('')}><X size={16} /></button></div>}
    {error && <div role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
    {resetToken &&     <div role="status" className="mt-5 break-all rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><p className="font-semibold">One-time reset token — share securely with the account holder.</p><code className="mt-2 block select-all font-mono text-xs">{resetToken}</code><Link to={`/reset-password#token=${encodeURIComponent(resetToken)}`} className="mt-3 inline-block font-semibold underline">Open password reset form</Link><button className="ml-4 text-xs underline" onClick={() => setResetToken('')}>Dismiss</button></div>}
    <div className="surface mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card dark:bg-[#1a2721]">
      <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#2b3b33]">
        <div><h2 className="font-semibold">{config.title}</h2><p className="mt-1 text-xs text-slate-500">{rows.length} records shown</p></div>
        <label className="relative block sm:w-64"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search records" className="w-full rounded-xl border border-slate-200 bg-transparent py-2.5 pl-9 pr-3 text-sm outline-none focus:border-forest dark:border-[#35483e]" /></label>
      </div>
      {loading ? <LoadingPage /> : rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:bg-[#223129]">
              <tr>{fields.map((field) => <th key={field} className="px-4 py-3">{field.replace(/([A-Z])/g, ' $1')}</th>)}<th className="px-4 py-3">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#2b3b33]">
              {rows.map((row) => <tr key={row._id} className="hover:bg-slate-50/60 dark:hover:bg-[#223129]">
                {fields.map((field) => <td key={field} className="max-w-[200px] truncate px-4 py-3.5">{formatCell(row[field], field)}</td>)}
                <td className="px-4 py-3"><div className="flex items-center gap-3">
                  <button onClick={() => toggleActive(row)} className="whitespace-nowrap text-xs font-semibold text-forest hover:underline dark:text-lime">{section === 'announcements' ? (row.isPublished ? 'Unpublish' : 'Publish') : (row.status === 'inactive' || row.status === 'withdrawn' || row.isActive === false ? 'Activate' : 'Deactivate')}</button>
                  {config.editable && <button onClick={() => { setMessage(''); setModal({ initial: row }); }} className="text-xs font-semibold text-slate-500 hover:underline">Edit</button>}
                  {section === 'users' && row.role !== 'owner' && (user.role === 'owner' || row.role !== 'admin') && <button onClick={() => issueReset(row)} className="text-xs font-semibold text-slate-500 hover:underline">Reset password</button>}
                </div></td>
              </tr>)}
            </tbody>
          </table>
        </div>
      ) : <div className="px-5 py-14 text-center"><div className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-slate-100 text-slate-500 dark:bg-[#223129]"><BookOpen size={18} /></div><h3 className="mt-3 text-sm font-semibold">Nothing here yet</h3><p className="mt-1 text-sm text-slate-500">Create the first record to get started.</p></div>}
      {!loading && rows.length === 0 && error && <div className="px-5 pb-5"><button onClick={load} className="text-sm font-semibold text-forest">Retry</button></div>}
    </div>
    {modal && <FormModal config={config} initial={modal.initial} options={options} managerRole={role} saving={saving} onClose={() => setModal(null)} onSubmit={saveRecord} />}
  </div>;
}

function SpecialPage({ role, section }) {
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [profile, setProfile] = useState(null);
  const [values, setValues] = useState({});
  const [websiteContent, setWebsiteContent] = useState({});
  const [websitePublished, setWebsitePublished] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    const path = section === 'teacher-batches' ? '/teacher/batches'
      : section === 'teacher-students' ? '/teacher/students'
        : section === 'my-record' ? '/my-record'
          : section === 'website-content' ? '/website-content' : '/institute/settings';
    api.get(path).then(({ data }) => {
      if (!active) return;
      if (section === 'my-record') { setProfile(data.data); }
      else if (section === 'institute-settings') {
        setValues(Object.fromEntries(data.data.map((setting) => [setting.key, setting.value])));
      } else if (section === 'website-content') {
        setWebsiteContent(Object.fromEntries(data.data.map((record) => [record.key, record.value])));
        setWebsitePublished(Object.fromEntries(data.data.map((record) => [record.key, record.isPublished])));
      } else setRows(data.data);
    }).catch((requestError) => setError(requestError.response?.data?.error || 'This view could not be loaded')).finally(() => setLoading(false));
    return () => { active = false; };
  }, [section]);

  async function saveSettings(event) {
    event.preventDefault();
    try {
      const { data } = await api.put('/institute/settings', values);
      setNotice('Institute settings saved.');
    } catch (requestError) { setError(requestError.response?.data?.error || 'Settings could not be saved'); }
  }

  async function saveWebsiteContent(key) {
    try {
      await api.put(`/website-content/${key}`, { value: websiteContent[key] || '', isPublished: Boolean(websitePublished[key]) });
      setNotice('Website content saved.');
      setError('');
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Website content could not be saved');
    }
  }

  if (loading) return <LoadingPage />;
  if (section === 'website-content') {
    const sections = [
      ['homepageHeadline', 'Homepage headline'],
      ['homepageDescription', 'Homepage description'],
      ['admissionsNotice', 'Admissions notice'],
      ['aboutIntroduction', 'About the institute'],
    ];
    return <div><PageHeading eyebrow={`${role} workspace`} title="Website content" description="Edit only the institute-approved homepage and about-page text fields." />
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      <div className="mt-6 grid gap-4 xl:grid-cols-2">{sections.map(([key, label]) => <section key={key} className="surface rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:bg-[#1a2721]">
        <label className="block text-sm font-semibold">{label}<textarea maxLength={2000} rows={4} value={websiteContent[key] || ''} onChange={(event) => setWebsiteContent((current) => ({ ...current, [key]: event.target.value }))} className="mt-2 w-full rounded-xl border border-slate-200 bg-transparent p-3 text-sm font-normal dark:border-[#35483e]" /></label>
        <div className="mt-3 flex items-center justify-between"><label className="flex items-center gap-2 text-xs text-slate-500"><input type="checkbox" checked={Boolean(websitePublished[key])} onChange={(event) => setWebsitePublished((current) => ({ ...current, [key]: event.target.checked }))} className="accent-forest" />Published</label><button onClick={() => saveWebsiteContent(key)} className="rounded-lg bg-forest px-4 py-2 text-xs font-semibold text-white">Save section</button></div>
      </section>)}</div>
    </div>;
  }
  if (section === 'institute-settings') return <div><PageHeading eyebrow="Owner workspace" title="Institute settings" description="Keep institute profile and approved branding in one place." />{error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}{notice && <p role="status" className="mt-4 text-sm text-emerald-700">{notice}</p>}<form onSubmit={saveSettings} className="surface mt-6 max-w-2xl space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:bg-[#1a2721]">{[['description', 'Institute description'], ['logoUrl', 'Logo URL'], ['email', 'Contact email'], ['phone', 'Contact phone'], ['address', 'Address'], ['tagline', 'Tagline']].map(([key, label]) => <label key={key} className="block text-sm font-medium">{label}<input value={values[key] || ''} onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-transparent px-3 py-2.5 dark:border-[#35483e]" /></label>)}<button className="rounded-xl bg-forest px-5 py-2.5 text-sm font-semibold text-white">Save settings</button></form></div>;
  if (section === 'my-record') return <div><PageHeading eyebrow={`${role} workspace`} title="My profile" description="Your personal contact information and institute record." />
    <div className="surface mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:bg-[#1a2721]">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><Info label="Name" value={profile?.user?.name || user.name} /><Info label="Login ID" value={profile?.user?.loginId || user.loginId} /><Info label="Role" value={role} /><Info label="Phone" value={profile?.profile?.phone} /><Info label="Email" value={profile?.profile?.email} />{role === 'teacher' ? <Info label="Qualification" value={profile?.profile?.qualification} /> : <Info label="Admission date" value={formatCell(profile?.profile?.admissionDate, 'admissionDate')} />}</div>
      {role === 'teacher' ? <div className="mt-5 border-t border-slate-100 pt-4 dark:border-[#2b3b33]"><h2 className="text-sm font-semibold">Assignment history</h2><p className="mt-1 text-sm text-slate-500">{profile?.assignments?.length || 0} assignments recorded</p></div> : <div className="mt-5 border-t border-slate-100 pt-4 dark:border-[#2b3b33]"><h2 className="text-sm font-semibold">Enrollment history</h2>{profile?.enrollments?.length ? <div className="mt-3 space-y-2">{profile.enrollments.map((entry) => <div key={entry._id} className="flex flex-wrap justify-between gap-2 rounded-xl bg-slate-50 p-3 text-sm dark:bg-[#223129]"><span>{entry.courseId?.name} · {entry.batchId?.name}</span><span className="capitalize text-slate-500">{entry.status}</span></div>)}</div> : <p className="mt-1 text-sm text-slate-500">No enrollment records yet.</p>}</div>}
    </div>
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
  </div>;
  const isStudents = section === 'teacher-students';
  const title = isStudents ? 'Students in my assigned batches' : 'My assigned batches & subjects';
  return <div><PageHeading eyebrow={`${role} workspace`} title={title} description={isStudents ? 'Only students currently enrolled in your assigned active batches are listed.' : 'These are the current batches and subjects assigned to you.'} />{error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}{rows.length ? <div className="mt-6 grid gap-3">{rows.map((row, index) => <article key={row._id || index} className="surface rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:bg-[#1a2721]">{isStudents ? <div className="flex flex-wrap justify-between gap-3"><div><h2 className="font-semibold">{row.studentId?.name || 'Student account'}</h2><p className="mt-1 text-sm text-slate-500">Login ID: {row.studentId?.loginId} · Batch: {row.batchId?.name}</p></div><span className="text-xs text-slate-400">Admitted {formatCell(row.admissionDate, 'date')}</span></div> : <div className="grid gap-3 sm:grid-cols-3"><Info label="Batch" value={row.batchId?.name} /><Info label="Course" value={row.batchId?.courseId?.name} /><Info label="Subject" value={row.subjectId?.name} /></div>}</article>)}</div> : <div className="surface mt-6 rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:bg-[#1a2721]">{isStudents ? 'No students in your active assigned batches.' : 'No active assignments yet.'}</div>}</div>;
}

export default function WorkspacePage() {
  const { role, section } = useParams();
  const { user } = useAuth();
  if (!user || role !== user.role || !allowedPages[role]?.includes(section)) return <div role="alert" className="p-6">This page is not available for your account.</div>;
  if (section === 'dashboard') return <Dashboard role={role} />;
  if (['attendance', 'fees', 'materials', 'assignments', 'tests'].includes(section)) return <Phase2Page section={section} />;
  return <ResourcePage role={role} section={section} />;
}
