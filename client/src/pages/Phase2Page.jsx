import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';

const moduleInfo = {
  attendance: ['Attendance', 'Record and review attendance within your institute access scope.'],
  fees: ['Fees', 'Manage course fee schedules, payments, receipts, and balances.'],
  materials: ['Study materials', 'Share and access files for assigned or enrolled batches.'],
  assignments: ['Assignments', 'Publish assignments, submit work, and review grades.'],
  tests: ['MCQ tests', 'Create scheduled tests or take and resume an active attempt.'],
};

function messageFrom(error, fallback) {
  return error.response?.data?.error || fallback;
}

function PageFrame({ section, role, children }) {
  const [title, description] = moduleInfo[section];
  return <div>
    <p className="text-xs font-bold uppercase tracking-[.16em] text-forest">{role} workspace</p>
    <h1 className="mt-2 text-2xl font-semibold tracking-tight md:text-3xl">{title}</h1>
    <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500 dark:text-slate-400">{description}</p>
    <div className="mt-6">{children}</div>
  </div>;
}

function Panel({ title, children }) {
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:border-[#2b3b33] dark:bg-[#1a2721]">
    <h2 className="mb-4 font-semibold">{title}</h2>{children}
  </section>;
}

function Input({ label, type = 'text', value, onChange, required = false, ...props }) {
  return <label className="block text-sm font-medium">{label}<input type={type} required={required} value={value ?? ''} onChange={(event) => onChange(event.target.value)} {...props} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-forest focus:ring-4 focus:ring-forest/10 dark:border-[#35483e] dark:bg-[#1a2721]" /></label>;
}

function NativeInput({ label, type = 'text', defaultValue, required = false, ...props }) {
  return <label className="block text-sm font-medium">{label}<input type={type} required={required} defaultValue={defaultValue ?? ''} {...props} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-forest dark:border-[#35483e] dark:bg-[#1a2721]" /></label>;
}

function Select({ label, value, onChange, options, required = false }) {
  return <label className="block text-sm font-medium">{label}<select required={required} value={value ?? ''} onChange={(event) => onChange(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-forest dark:border-[#35483e] dark:bg-[#1a2721]"><option value="">Select…</option>{options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label>;
}

function Notice({ error, success }) {
  return <>
    {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
    {success && <p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{success}</p>}
  </>;
}

function uniqueOptions(options) {
  return [...new Map(options.map((option) => [option.id, option])).values()];
}

function ActionButton({ children, disabled = false, onClick, type = 'button' }) {
  return <button type={type} disabled={disabled} onClick={onClick} className="rounded-xl bg-forest px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#244d39] disabled:cursor-not-allowed disabled:opacity-60">{children}</button>;
}

function usePageStatus() {
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  return { error, success, setError, setSuccess };
}

function AttendancePage({ role }) {
  const { error, success, setError, setSuccess } = usePageStatus();
  const [records, setRecords] = useState([]);
  const [batches, setBatches] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [students, setStudents] = useState([]);
  const [summary, setSummary] = useState(null);
  const [form, setForm] = useState({ batchId: '', subjectId: '', studentId: '', date: new Date().toISOString().slice(0, 10), status: 'present', notes: '' });
  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/phase2/attendance');
      setRecords(data.data);
      const summaryResponse = await api.get('/phase2/attendance/summary');
      setSummary(summaryResponse.data.data);
      if (role === 'teacher') {
        const [batchResponse, studentResponse] = await Promise.all([api.get('/teacher/batches'), api.get('/teacher/students')]);
        const assignments = batchResponse.data.data;
        setBatches(uniqueOptions(assignments.map((item) => ({ id: item.batchId?._id, label: item.batchId?.name })).filter((item) => item.id)));
        setSubjects(uniqueOptions(assignments.map((item) => ({ id: item.subjectId?._id, label: item.subjectId?.name })).filter((item) => item.id)));
        setStudents(studentResponse.data.data.map((item) => ({ id: item.studentId?._id, label: item.studentId?.name, batchId: item.batchId?._id })).filter((item) => item.id));
      } else if (role === 'owner') {
        const [batchResponse, subjectResponse, studentResponse] = await Promise.all([
          api.get('/batches?limit=100'), api.get('/subjects?limit=100'), api.get('/users?limit=100&role=student'),
        ]);
        setBatches(batchResponse.data.data.map((item) => ({ id: item._id, label: item.name })));
        setSubjects(subjectResponse.data.data.map((item) => ({ id: item._id, label: item.name })));
        setStudents(studentResponse.data.data.map((item) => ({ id: item._id, label: item.name })));
      }
    } catch (requestError) { setError(messageFrom(requestError, 'Attendance could not be loaded')); }
  }, [role, setError]);
  useEffect(() => { load(); }, [load]);
  const batchStudents = role === 'teacher' ? students.filter((item) => item.batchId === form.batchId) : students;

  async function mark(event) {
    event.preventDefault();
    setError(''); setSuccess('');
    try {
      await api.post('/phase2/attendance', form);
      setSuccess('Attendance recorded.');
      await load();
    } catch (requestError) { setError(messageFrom(requestError, 'Attendance could not be recorded')); }
  }

  async function correct(record, status) {
    setError(''); setSuccess('');
    try {
      await api.patch(`/phase2/attendance/${record._id}`, { status, notes: record.notes || '' });
      setSuccess('Attendance correction saved and audited.');
      await load();
    } catch (requestError) { setError(messageFrom(requestError, 'Attendance could not be updated')); }
  }

  return <PageFrame section="attendance" role={role}>
    <Notice error={error} success={success} />
    {summary && <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">{[['Present', summary.present], ['Absent', summary.absent], ['Leave', summary.leave], ['Attendance', `${summary.percentage}%`]].map(([label, value]) => <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#2b3b33] dark:bg-[#1a2721]"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-xl font-semibold">{value}</p></div>)}</div>}
    {role === 'teacher' && <Panel title="Mark attendance"><form onSubmit={mark} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Select label="Batch" required value={form.batchId} options={batches} onChange={(value) => setForm({ ...form, batchId: value, studentId: '' })} />
      <Select label="Subject" required value={form.subjectId} options={subjects} onChange={(value) => setForm({ ...form, subjectId: value })} />
      <Select label="Student" required value={form.studentId} options={batchStudents.map(({ id, label }) => ({ id, label }))} onChange={(value) => setForm({ ...form, studentId: value })} />
      <Input label="Date" type="date" required value={form.date} onChange={(value) => setForm({ ...form, date: value })} />
      <Select label="Status" value={form.status} options={['present', 'absent', 'leave'].map((value) => ({ id: value, label: value }))} onChange={(value) => setForm({ ...form, status: value })} />
      <Input label="Notes (optional)" value={form.notes} onChange={(value) => setForm({ ...form, notes: value })} />
      <div className="sm:col-span-2 lg:col-span-3"><ActionButton type="submit">Record attendance</ActionButton></div>
    </form></Panel>}
    <Panel title={role === 'student' ? 'My attendance records' : 'Attendance records'}>
      {records.length ? <div className="space-y-3">{records.map((record) => <div key={record._id} className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-5 sm:items-center dark:bg-[#223129]">
        <span className="font-medium">{record.studentId?.name || 'My record'}</span><span>{record.batchId?.name}</span><span>{record.subjectId?.name}</span><span>{new Date(record.date).toLocaleDateString()} · <strong className="capitalize">{record.status}</strong></span>
        {role === 'owner' ? <select aria-label={`Correct attendance for ${record.studentId?.name}`} value={record.status} onChange={(event) => correct(record, event.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm dark:bg-[#1a2721]">{['present', 'absent', 'leave'].map((status) => <option key={status} value={status}>{status}</option>)}</select> : <span className="truncate text-sm text-slate-500">{record.notes}</span>}
      </div>)}</div> : <p className="text-sm text-slate-500">No attendance records are available.</p>}
    </Panel>
  </PageFrame>;
}

function FeesPage({ role }) {
  const { error, success, setError, setSuccess } = usePageStatus();
  const [structures, setStructures] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [paymentAccounts, setPaymentAccounts] = useState([]);
  const [report, setReport] = useState(null);
  const [courses, setCourses] = useState([]);
  const [enrollments, setEnrollments] = useState([]);
  const [receipt, setReceipt] = useState(null);
  const [structure, setStructure] = useState({ courseId: '', totalAmount: '', count: 1, dueDate: new Date().toISOString().slice(0, 10) });
  const [enrollmentId, setEnrollmentId] = useState('');
  const [payment, setPayment] = useState({ feeAccountId: '', installmentIndex: '', amount: '', method: 'cash', otherMethod: '', reference: '' });
  const load = useCallback(async () => {
    try {
      if (role === 'owner') {
        const [structureResponse, accountResponse, reportResponse, courseResponse, enrollmentResponse] = await Promise.all([
          api.get('/phase2/fee-structures'), api.get('/phase2/fee-accounts'), api.get('/phase2/reports'),
          api.get('/courses?limit=100'), api.get('/enrollments?limit=500&status=active'),
        ]);
        setStructures(structureResponse.data.data); setAccounts(accountResponse.data.data); setReport(reportResponse.data.data);
        setCourses(courseResponse.data.data); setEnrollments(enrollmentResponse.data.data);
      } else if (role === 'teacher') {
        const { data } = await api.get('/phase2/payment-accounts');
        setPaymentAccounts(data.data);
      } else {
        const { data } = await api.get('/phase2/fee-accounts');
        setAccounts(data.data);
      }
    } catch (requestError) { setError(messageFrom(requestError, 'Fee records could not be loaded')); }
  }, [role, setError]);
  useEffect(() => { load(); }, [load]);
  const chosenPaymentAccount = paymentAccounts.find((item) => item.id === payment.feeAccountId);

  async function saveStructure(event) {
    event.preventDefault(); setError(''); setSuccess('');
    const total = Math.round(Number(structure.totalAmount) * 100);
    const count = Number(structure.count);
    const base = Math.floor(total / count);
    const due = new Date(`${structure.dueDate}T12:00:00`);
    const installments = Array.from({ length: count }, (_value, index) => {
      const date = new Date(due); date.setMonth(date.getMonth() + index);
      return { label: `Installment ${index + 1}`, amount: (base + (index === count - 1 ? total - base * count : 0)) / 100, dueDate: date.toISOString() };
    });
    try {
      await api.put('/phase2/fee-structures', { courseId: structure.courseId, totalAmount: total / 100, installments });
      setSuccess('Course fee schedule saved. Existing fee accounts retain their original snapshot.');
      await load();
    } catch (requestError) { setError(messageFrom(requestError, 'Fee schedule could not be saved')); }
  }

  async function createAccount(event) {
    event.preventDefault(); setError(''); setSuccess('');
    try {
      await api.post('/phase2/fee-accounts', { enrollmentId });
      setSuccess('Fee account created from the current course fee schedule.');
      setEnrollmentId('');
      await load();
    } catch (requestError) { setError(messageFrom(requestError, 'Fee account could not be created')); }
  }

  async function recordPayment(event) {
    event.preventDefault(); setError(''); setSuccess('');
    try {
      const { data } = await api.post('/phase2/payments', {
        ...payment, installmentIndex: Number(payment.installmentIndex), amount: Number(payment.amount),
        requestKey: crypto.randomUUID(),
      });
      setReceipt(data.data);
      setSuccess(`Payment recorded. Receipt ${data.data.receiptNo}.`);
      setPayment({ feeAccountId: '', installmentIndex: '', amount: '', method: 'cash', otherMethod: '', reference: '' });
      await load();
    } catch (requestError) { setError(messageFrom(requestError, 'Payment could not be recorded')); }
  }

  return <PageFrame section="fees" role={role}>
    <Notice error={error} success={success} />
    {role === 'owner' && <>
      {report && <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">{[['Fees', report.totals.total], ['Paid', report.totals.paid], ['Balance', report.totals.balance], ['Overdue', report.totals.overdue]].map(([label, value]) => <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#2b3b33] dark:bg-[#1a2721]"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-xl font-semibold">₹{Number(value).toFixed(2)}</p></div>)}</div>}
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Configure course fee schedule"><form onSubmit={saveStructure} className="space-y-4">
          <Select label="Course" required value={structure.courseId} options={courses.map((item) => ({ id: item._id, label: item.name }))} onChange={(value) => setStructure({ ...structure, courseId: value })} />
          <Input label="Total fee (₹)" type="number" min="0.01" step="0.01" required value={structure.totalAmount} onChange={(value) => setStructure({ ...structure, totalAmount: value })} />
          <Input label="Number of monthly installments" type="number" min="1" max="24" required value={structure.count} onChange={(value) => setStructure({ ...structure, count: value })} />
          <Input label="First installment due" type="date" required value={structure.dueDate} onChange={(value) => setStructure({ ...structure, dueDate: value })} />
          <ActionButton type="submit">Save fee schedule</ActionButton>
        </form></Panel>
        <Panel title="Create an enrolled student's fee account"><form onSubmit={createAccount} className="space-y-4">
          <Select label="Active enrollment" required value={enrollmentId} options={enrollments.map((item) => ({ id: item._id, label: `${item.studentId?.name || 'Student'} · ${item.courseId?.name || 'Course'} · ${item.batchId?.name || 'Batch'}` }))} onChange={setEnrollmentId} />
          <ActionButton type="submit">Create fee account</ActionButton>
          <p className="text-xs text-slate-500">Fee accounts snapshot the course schedule; changing a course schedule will not rewrite existing balances.</p>
        </form></Panel>
      </div>
      <Panel title="Fee account balances"><AccountList accounts={accounts} onSelectReceipt={setReceipt} /></Panel>
      <Panel title="Course fee schedules"><div className="space-y-2">{structures.map((item) => <div key={item.id} className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-[#223129]"><strong>{item.courseId?.name}</strong> · ₹{item.totalAmount.toFixed(2)} · {item.installments.length} installments</div>)}{!structures.length && <p className="text-sm text-slate-500">No fee schedules configured.</p>}</div></Panel>
    </>}
    {role === 'teacher' && <Panel title="Record a payment for an assigned-batch student"><form onSubmit={recordPayment} className="grid gap-4 sm:grid-cols-2">
      <Select label="Student fee account" required value={payment.feeAccountId} options={paymentAccounts.map((item) => ({ id: item.id, label: `${item.student?.name || 'Student'} · ${item.batch?.name || 'Batch'}` }))} onChange={(value) => setPayment({ ...payment, feeAccountId: value, installmentIndex: '' })} />
      <Select label="Outstanding installment" required value={payment.installmentIndex} options={(chosenPaymentAccount?.installments || []).map((item) => ({ id: String(item.index), label: `${item.label} · ₹${item.balance.toFixed(2)} remaining` }))} onChange={(value) => setPayment({ ...payment, installmentIndex: value })} />
      <Input label="Amount (₹)" type="number" min="0.01" step="0.01" required value={payment.amount} onChange={(value) => setPayment({ ...payment, amount: value })} />
      <Select label="Payment method" value={payment.method} options={['cash', 'upi', 'bank_transfer', 'card', 'other'].map((value) => ({ id: value, label: value.replace('_', ' ') }))} onChange={(value) => setPayment({ ...payment, method: value })} />
      {payment.method === 'other' && <Input label="Other method" required value={payment.otherMethod} onChange={(value) => setPayment({ ...payment, otherMethod: value })} />}
      <Input label="Reference (optional)" value={payment.reference} onChange={(value) => setPayment({ ...payment, reference: value })} />
      <div className="sm:col-span-2"><ActionButton type="submit">Record payment</ActionButton></div>
      <p className="sm:col-span-2 text-xs text-slate-500">This form permits payments only for active enrollments in your currently assigned batches. Financial reports remain Owner-only.</p>
    </form></Panel>}
    {role === 'student' && <Panel title="My fee accounts"><AccountList accounts={accounts} onSelectReceipt={setReceipt} /></Panel>}
    {receipt && <Panel title="Payment receipt"><div className="space-y-2 text-sm"><p><strong>Receipt:</strong> {receipt.receiptNo}</p>{receipt.studentName && <p><strong>Student:</strong> {receipt.studentName}</p>}{receipt.courseName && <p><strong>Course:</strong> {receipt.courseName}</p>}<p><strong>Amount:</strong> ₹{Number(receipt.amount).toFixed(2)}</p><p><strong>Method:</strong> {receipt.method === 'other' ? receipt.otherMethod : receipt.method.replace('_', ' ')}</p><p><strong>Recorded:</strong> {new Date(receipt.recordedAt).toLocaleString()}</p></div><button onClick={() => window.print()} className="mt-4 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold">Print receipt</button></Panel>}
  </PageFrame>;
}

function AccountList({ accounts, onSelectReceipt }) {
  return accounts.length ? <div className="space-y-3">{accounts.map((account) => <div key={account._id} className="rounded-xl bg-slate-50 p-4 dark:bg-[#223129]"><div className="flex flex-wrap justify-between gap-2"><strong>{account.studentId?.name || 'My account'} · {account.courseId?.name}</strong><span>Balance ₹{Number(account.balance).toFixed(2)}</span></div><p className="mt-1 text-xs text-slate-500">{account.batchId?.name} · Total ₹{Number(account.totalAmount).toFixed(2)} · Paid ₹{Number(account.paidAmount).toFixed(2)}</p><div className="mt-3 space-y-2">{account.installments.map((item) => <p key={item._id} className="text-sm">{item.label}: ₹{Number(item.paidAmount).toFixed(2)} paid, ₹{Number(item.balance).toFixed(2)} remaining · due {new Date(item.dueDate).toLocaleDateString()}</p>)}</div>{account.payments?.length > 0 && <div className="mt-3 border-t border-slate-200 pt-2 dark:border-[#35483e]">{account.payments.map((item) => <button key={item._id} onClick={() => onSelectReceipt({ ...item, studentName: account.studentId?.name, courseName: account.courseId?.name })} className="mr-3 block py-1 text-left text-xs text-slate-500 hover:underline">{item.receiptNo} · ₹{Number(item.amount).toFixed(2)} · {new Date(item.recordedAt).toLocaleDateString()} · View receipt</button>)}</div>}</div>)}</div> : <p className="text-sm text-slate-500">No fee accounts are available.</p>;
}

function downloadFile(url, filename) {
  return api.get(url, { responseType: 'blob' }).then(({ data }) => {
    const objectUrl = URL.createObjectURL(data);
    const anchor = document.createElement('a');
    anchor.href = objectUrl; anchor.download = filename; anchor.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  });
}

function MaterialPage({ role }) {
  const { error, success, setError, setSuccess } = usePageStatus();
  const [materials, setMaterials] = useState([]);
  const [batches, setBatches] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [form, setForm] = useState({ batchId: '', subjectId: '', title: '', description: '' });
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/phase2/materials');
      setMaterials(data.data);
      if (role !== 'student') {
        if (role === 'teacher') {
          const response = await api.get('/teacher/batches');
          const assignments = response.data.data;
          setBatches(assignments.map((item) => ({ id: item.batchId?._id, label: item.batchId?.name })).filter((item) => item.id));
          setSubjects(assignments.map((item) => ({ id: item.subjectId?._id, label: item.subjectId?.name })).filter((item) => item.id));
        } else {
          const [batchResponse, subjectResponse] = await Promise.all([api.get('/batches?limit=100'), api.get('/subjects?limit=100')]);
          setBatches(batchResponse.data.data.map((item) => ({ id: item._id, label: item.name })));
          setSubjects(subjectResponse.data.data.map((item) => ({ id: item._id, label: item.name })));
        }
      }
    } catch (requestError) { setError(messageFrom(requestError, 'Study materials could not be loaded')); }
  }, [role, setError]);
  useEffect(() => { load(); }, [load]);

  async function upload(event) {
    event.preventDefault(); setError(''); setSuccess('');
    if (!file) { setError('Choose a PDF, JPEG, PNG, or WebP file.'); return; }
    const formData = new FormData();
    Object.entries(form).forEach(([key, value]) => formData.append(key, value));
    formData.append('file', file);
    setLoading(true);
    try {
      await api.post('/phase2/materials', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
      setSuccess('Study material uploaded securely.');
      setForm({ batchId: '', subjectId: '', title: '', description: '' }); setFile(null);
      await load();
    } catch (requestError) { setError(messageFrom(requestError, 'Study material could not be uploaded')); }
    finally { setLoading(false); }
  }

  async function download(material) {
    setError('');
    try { await downloadFile(`/phase2/materials/${material._id}/file`, material.file.originalName); }
    catch (requestError) { setError(messageFrom(requestError, 'File could not be downloaded')); }
  }

  return <PageFrame section="materials" role={role}>
    <Notice error={error} success={success} />
    {role !== 'student' && <Panel title="Upload study material"><form onSubmit={upload} className="grid gap-4 sm:grid-cols-2">
      <Select label="Batch" required value={form.batchId} options={batches} onChange={(value) => setForm({ ...form, batchId: value })} />
      <Select label="Subject" required value={form.subjectId} options={subjects} onChange={(value) => setForm({ ...form, subjectId: value })} />
      <Input label="Title" required value={form.title} onChange={(value) => setForm({ ...form, title: value })} />
      <Input label="Description" value={form.description} onChange={(value) => setForm({ ...form, description: value })} />
      <label className="block text-sm font-medium">File<input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" required onChange={(event) => setFile(event.target.files?.[0] || null)} className="mt-1.5 block w-full text-sm" /></label>
      <div className="flex items-end"><ActionButton disabled={loading} type="submit">{loading ? 'Uploading…' : 'Upload file'}</ActionButton></div>
      <p className="sm:col-span-2 text-xs text-slate-500">Files are stored privately and downloaded through an access-checked API. Maximum size is configured on the server (10 MB default).</p>
    </form></Panel>}
    <Panel title="Available study materials">{materials.length ? <div className="space-y-3">{materials.map((item) => <div key={item._id} className="flex flex-col justify-between gap-3 rounded-xl bg-slate-50 p-4 sm:flex-row sm:items-center dark:bg-[#223129]"><div><p className="font-semibold">{item.title}</p><p className="mt-1 text-xs text-slate-500">{item.batchId?.name} · {item.subjectId?.name} · {item.file.originalName}</p>{item.description && <p className="mt-2 text-sm">{item.description}</p>}</div><ActionButton onClick={() => download(item)}>Download</ActionButton></div>)}</div> : <p className="text-sm text-slate-500">No study materials are available.</p>}</Panel>
  </PageFrame>;
}

function AssignmentPage({ role }) {
  const { error, success, setError, setSuccess } = usePageStatus();
  const [assignments, setAssignments] = useState([]);
  const [batches, setBatches] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [form, setForm] = useState({ batchId: '', subjectId: '', title: '', instructions: '', dueAt: '', maxScore: 100, status: 'published' });
  const [files, setFiles] = useState([]);
  const [selected, setSelected] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/phase2/assignments');
      setAssignments(data.data);
      if (role === 'teacher') {
        const response = await api.get('/teacher/batches');
        const list = response.data.data;
        setBatches(list.map((item) => ({ id: item.batchId?._id, label: item.batchId?.name })).filter((item) => item.id));
        setSubjects(list.map((item) => ({ id: item.subjectId?._id, label: item.subjectId?.name })).filter((item) => item.id));
      }
    } catch (requestError) { setError(messageFrom(requestError, 'Assignments could not be loaded')); }
  }, [role, setError]);
  useEffect(() => { load(); }, [load]);

  async function createAssignment(event) {
    event.preventDefault(); setError(''); setSuccess('');
    const data = new FormData();
    Object.entries(form).forEach(([key, value]) => data.append(key, value));
    Array.from(files).slice(0, 5).forEach((file) => data.append('attachments', file));
    setLoading(true);
    try {
      await api.post('/phase2/assignments', data, { headers: { 'Content-Type': 'multipart/form-data' } });
      setSuccess('Assignment published.');
      setForm({ batchId: '', subjectId: '', title: '', instructions: '', dueAt: '', maxScore: 100, status: 'published' }); setFiles([]);
      await load();
    } catch (requestError) { setError(messageFrom(requestError, 'Assignment could not be created')); }
    finally { setLoading(false); }
  }

  async function loadSubmissions(assignment) {
    setSelected(assignment); setError('');
    try {
      const { data } = await api.get(`/phase2/assignments/${assignment._id}/submissions`);
      setSubmissions(data.data);
    } catch (requestError) { setError(messageFrom(requestError, 'Submissions could not be loaded')); }
  }

  async function changeAssignmentStatus(assignment, status) {
    setError(''); setSuccess('');
    try {
      await api.patch(`/phase2/assignments/${assignment._id}`, { status });
      setSuccess('Assignment status updated.');
      await load();
    } catch (requestError) { setError(messageFrom(requestError, 'Assignment status could not be updated')); }
  }

  async function submitWork(event) {
    event.preventDefault(); setError(''); setSuccess('');
    const formElement = event.currentTarget;
    const data = new FormData();
    const responseText = formElement.elements.namedItem('response').value.trim();
    if (responseText) data.append('response', responseText);
    const attachmentInput = formElement.elements.namedItem('attachments');
    for (const file of attachmentInput.files) {
      if (file.name && file.size > 0) data.append('attachments', file);
    }
    setLoading(true);
    try {
      await api.post(`/phase2/assignments/${selected._id}/submissions`, data, { headers: { 'Content-Type': 'multipart/form-data' } });
      setSuccess('Your submission was received.');
      await loadSubmissions(selected);
    } catch (requestError) { setError(messageFrom(requestError, 'Submission could not be sent')); }
    finally { setLoading(false); }
  }

  async function grade(submission, event) {
    event.preventDefault(); setError(''); setSuccess('');
    const data = new FormData(event.currentTarget);
    try {
      await api.patch(`/phase2/assignments/${selected._id}/submissions/${submission._id}`, { score: Number(data.get('score')), feedback: data.get('feedback') });
      setSuccess('Grade saved.');
      await loadSubmissions(selected);
    } catch (requestError) { setError(messageFrom(requestError, 'Grade could not be saved')); }
  }

  async function download(url, name) {
    setError('');
    try { await downloadFile(url, name); }
    catch (requestError) { setError(messageFrom(requestError, 'Attachment could not be downloaded')); }
  }

  return <PageFrame section="assignments" role={role}>
    <Notice error={error} success={success} />
    {role === 'teacher' && <Panel title="Create assignment"><form onSubmit={createAssignment} className="grid gap-4 sm:grid-cols-2">
      <Select label="Batch" required value={form.batchId} options={batches} onChange={(value) => setForm({ ...form, batchId: value })} />
      <Select label="Subject" required value={form.subjectId} options={subjects} onChange={(value) => setForm({ ...form, subjectId: value })} />
      <Input label="Title" required value={form.title} onChange={(value) => setForm({ ...form, title: value })} />
      <Input label="Due date and time" type="datetime-local" required value={form.dueAt} onChange={(value) => setForm({ ...form, dueAt: value })} />
      <Input label="Maximum score" type="number" min="1" required value={form.maxScore} onChange={(value) => setForm({ ...form, maxScore: value })} />
      <label className="block text-sm font-medium">Instructions<textarea required rows={3} value={form.instructions} onChange={(event) => setForm({ ...form, instructions: event.target.value })} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-[#35483e] dark:bg-[#1a2721]" /></label>
      <label className="block text-sm font-medium">Attachments (up to 5)<input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(event) => setFiles(event.target.files || [])} className="mt-1.5 block w-full text-sm" /></label>
      <div className="flex items-end"><ActionButton disabled={loading} type="submit">{loading ? 'Publishing…' : 'Publish assignment'}</ActionButton></div>
    </form></Panel>}
    <Panel title="Assignments">{assignments.length ? <div className="space-y-3">{assignments.map((item) => <article key={item._id} className="rounded-xl bg-slate-50 p-4 dark:bg-[#223129]">
      <div className="flex flex-col justify-between gap-3 sm:flex-row"><div><h3 className="font-semibold">{item.title}</h3><p className="mt-1 text-xs text-slate-500">{item.batchId?.name} · {item.subjectId?.name} · Due {new Date(item.dueAt).toLocaleString()} · {item.maxScore} points</p><p className="mt-2 text-sm">{item.instructions}</p><p className="mt-1 text-xs capitalize text-slate-500">{item.status}</p></div><div className="flex flex-wrap items-center gap-2">{item.attachments.map((file, index) => <button key={file.storageKey} onClick={() => download(`/phase2/assignments/${item._id}/attachments/${index}`, file.originalName)} className="text-xs font-semibold text-forest underline">{file.originalName}</button>)}{role !== 'student' && <ActionButton onClick={() => loadSubmissions(item)}>Submissions</ActionButton>}{role === 'owner' && <select aria-label={`Set ${item.title} status`} value={item.status} onChange={(event) => changeAssignmentStatus(item, event.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs dark:bg-[#1a2721]">{['draft', 'published', 'closed'].map((status) => <option key={status} value={status}>{status}</option>)}</select>}{role === 'student' && <ActionButton onClick={() => loadSubmissions(item)}>Submit / view feedback</ActionButton>}</div></div>
    </article>)}</div> : <p className="text-sm text-slate-500">No assignments are available.</p>}</Panel>
    {selected && role === 'student' && <Panel title={`Submit work: ${selected.title}`}><form onSubmit={submitWork} className="space-y-4"><label className="block text-sm font-medium">Written response<textarea name="response" rows={5} maxLength={10000} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-[#35483e] dark:bg-[#1a2721]" /></label><label className="block text-sm font-medium">Attachments (up to 5)<input name="attachments" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp" className="mt-1.5 block w-full text-sm" /></label><ActionButton disabled={loading} type="submit">{loading ? 'Submitting…' : 'Submit assignment'}</ActionButton></form>
      {submissions.map((submission) => <div key={submission._id} className="mt-4 rounded-xl border border-slate-200 p-4 dark:border-[#35483e]"><p className="text-sm">Submitted {new Date(submission.submittedAt).toLocaleString()}</p><p className="mt-2 text-sm">Grade: {submission.score ?? 'Awaiting review'}{selected.maxScore ? ` / ${selected.maxScore}` : ''}</p>{submission.feedback && <p className="mt-2 text-sm">Feedback: {submission.feedback}</p>}{submission.attachments.map((file, index) => <button key={file.storageKey} onClick={() => download(`/phase2/assignments/${selected._id}/submissions/${submission._id}/attachments/${index}`, file.originalName)} className="mr-3 mt-2 text-xs font-semibold text-forest underline">{file.originalName}</button>)}</div>)}
    </Panel>}
    {selected && role !== 'student' && <Panel title={`Review submissions: ${selected.title}`}>{submissions.length ? <div className="space-y-4">{submissions.map((submission) => <div key={submission._id} className="rounded-xl bg-slate-50 p-4 dark:bg-[#223129]"><p className="font-medium">{submission.studentId?.name} · submitted {new Date(submission.submittedAt).toLocaleString()}</p><p className="mt-2 whitespace-pre-wrap text-sm">{submission.response || 'No written response.'}</p>{submission.attachments.map((file, index) => <button key={file.storageKey} onClick={() => download(`/phase2/assignments/${selected._id}/submissions/${submission._id}/attachments/${index}`, file.originalName)} className="mr-3 mt-2 text-xs font-semibold text-forest underline">{file.originalName}</button>)}    <form onSubmit={(event) => grade(submission, event)} className="mt-4 grid gap-3 sm:grid-cols-[120px_1fr_auto]"><NativeInput name="score" label={`Score (max ${selected.maxScore})`} type="number" min="0" max={selected.maxScore} required defaultValue={submission.score ?? ''} /><NativeInput name="feedback" label="Feedback" defaultValue={submission.feedback} /><ActionButton type="submit">Save grade</ActionButton></form></div>)}</div> : <p className="text-sm text-slate-500">No submissions yet.</p>}</Panel>}
  </PageFrame>;
}

function TestPage({ role }) {
  const { error, success, setError, setSuccess } = usePageStatus();
  const [tests, setTests] = useState([]);
  const [batches, setBatches] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [testForm, setTestForm] = useState({ batchId: '', subjectId: '', title: '', instructions: '', startsAt: '', endsAt: '', durationSeconds: 1800, maxAttempts: 1 });
  const [questions, setQuestions] = useState([{ prompt: '', options: ['', '', '', ''], correctOptionIndex: 0, marks: 1, negativeMarks: 0 }]);
  const [attempt, setAttempt] = useState(null);
  const [resultRows, setResultRows] = useState([]);
  const [answers, setAnswers] = useState([]);
  const [remaining, setRemaining] = useState(0);
  const submitting = useRef(false);
  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/phase2/tests');
      setTests(data.data);
      if (role === 'teacher') {
        const response = await api.get('/teacher/batches');
        const list = response.data.data;
        setBatches(uniqueOptions(list.map((item) => ({ id: item.batchId?._id, label: item.batchId?.name })).filter((item) => item.id)));
        setSubjects(uniqueOptions(list.map((item) => ({ id: item.subjectId?._id, label: item.subjectId?.name })).filter((item) => item.id)));
      }
    } catch (requestError) { setError(messageFrom(requestError, 'Tests could not be loaded')); }
  }, [role, setError]);
  useEffect(() => { load(); }, [load]);

  const submitAttempt = useCallback(async () => {
    if (!attempt || attempt.status !== 'in_progress' || submitting.current) return;
    submitting.current = true;
    try {
      const { data } = await api.post(`/phase2/tests/${attempt.testId}/attempts/${attempt.id}/submit`);
      setAttempt(data.data); setSuccess(data.data.status === 'timed_out' ? 'Time expired. Your test was submitted automatically.' : 'Test submitted.');
    } catch (requestError) { setError(messageFrom(requestError, 'Test could not be submitted')); }
    finally { submitting.current = false; }
  }, [attempt, setError, setSuccess]);

  useEffect(() => {
    if (!attempt || attempt.status !== 'in_progress') return undefined;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((new Date(attempt.expiresAt).getTime() - Date.now()) / 1000));
      setRemaining(seconds);
      if (seconds === 0) submitAttempt();
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [attempt, submitAttempt]);

  async function createTest(event) {
    event.preventDefault(); setError(''); setSuccess('');
    try {
      await api.post('/phase2/tests', {
        ...testForm,
        startsAt: new Date(testForm.startsAt).toISOString(),
        endsAt: new Date(testForm.endsAt).toISOString(),
        durationSeconds: Number(testForm.durationSeconds),
        maxAttempts: Number(testForm.maxAttempts),
        status: 'published',
        questions: questions.map((question) => ({
          ...question, options: question.options.map((text) => text.trim()).filter(Boolean),
          correctOptionIndex: Number(question.correctOptionIndex), marks: Number(question.marks), negativeMarks: Number(question.negativeMarks),
        })),
      });
      setSuccess('MCQ test created. Only the server retains the answer key.');
      await load();
    } catch (requestError) { setError(messageFrom(requestError, 'Test could not be created')); }
  }

  async function startTest(test) {
    setError(''); setSuccess('');
    try {
      const { data } = await api.post(`/phase2/tests/${test._id}/attempts`);
      setAttempt(data.data); setAnswers(data.data.answers || []);
    } catch (requestError) { setError(messageFrom(requestError, 'Test attempt could not be started')); }
  }

  async function chooseAnswer(questionIndex, selectedOptionIndex) {
    const next = [...answers.filter((item) => item.questionIndex !== questionIndex), { questionIndex, selectedOptionIndex }];
    setAnswers(next);
    try {
      const { data } = await api.put(`/phase2/tests/${attempt.testId}/attempts/${attempt.id}/answers`, { answers: next });
      if (data.data.status !== 'in_progress') setAttempt(data.data);
    } catch (requestError) { setError(messageFrom(requestError, 'Answer could not be saved')); }
  }

  async function results(test) {
    setError(''); setSuccess('');
    try {
      const { data } = await api.get(`/phase2/tests/${test._id}/results`);
      setResultRows(data.data);
      setSuccess(`Results loaded: ${data.data.length} completed attempt(s).`);
    } catch (requestError) { setError(messageFrom(requestError, 'Results could not be loaded')); }
  }

  async function updateTest(test, changes) {
    setError(''); setSuccess('');
    try {
      await api.patch(`/phase2/tests/${test._id}`, changes);
      setSuccess('Test settings updated.');
      await load();
    } catch (requestError) { setError(messageFrom(requestError, 'Test settings could not be updated')); }
  }

  return <PageFrame section="tests" role={role}>
    <Notice error={error} success={success} />
    {role === 'teacher' && <Panel title="Create a scheduled MCQ test"><form onSubmit={createTest} className="grid gap-4 sm:grid-cols-2">
      <Select label="Batch" required value={testForm.batchId} options={batches} onChange={(value) => setTestForm({ ...testForm, batchId: value })} />
      <Select label="Subject" required value={testForm.subjectId} options={subjects} onChange={(value) => setTestForm({ ...testForm, subjectId: value })} />
      <Input label="Title" required value={testForm.title} onChange={(value) => setTestForm({ ...testForm, title: value })} />
      <Input label="Instructions" value={testForm.instructions} onChange={(value) => setTestForm({ ...testForm, instructions: value })} />
      <Input label="Starts at" type="datetime-local" required value={testForm.startsAt} onChange={(value) => setTestForm({ ...testForm, startsAt: value })} />
      <Input label="Ends at" type="datetime-local" required value={testForm.endsAt} onChange={(value) => setTestForm({ ...testForm, endsAt: value })} />
      <Input label="Duration (seconds)" type="number" min="60" required value={testForm.durationSeconds} onChange={(value) => setTestForm({ ...testForm, durationSeconds: value })} />
      <Input label="Maximum attempts" type="number" min="1" max="5" required value={testForm.maxAttempts} onChange={(value) => setTestForm({ ...testForm, maxAttempts: value })} />
      {questions.map((question, questionIndex) => <fieldset key={questionIndex} className="grid gap-4 rounded-xl border border-slate-200 p-4 sm:col-span-2 sm:grid-cols-2 dark:border-[#35483e]">
        <legend className="px-2 text-sm font-semibold">Question {questionIndex + 1}</legend>
        <label className="block text-sm font-medium sm:col-span-2">Prompt<textarea required rows={3} value={question.prompt} onChange={(event) => setQuestions(questions.map((item, index) => index === questionIndex ? { ...item, prompt: event.target.value } : item))} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-[#35483e] dark:bg-[#1a2721]" /></label>
        {question.options.map((option, optionIndex) => <Input key={optionIndex} label={`Option ${optionIndex + 1}`} required value={option} onChange={(value) => setQuestions(questions.map((item, index) => index === questionIndex ? { ...item, options: item.options.map((entry, current) => current === optionIndex ? value : entry) } : item))} />)}
        <Select label="Correct option" value={String(question.correctOptionIndex)} options={question.options.map((_value, index) => ({ id: String(index), label: `Option ${index + 1}` }))} onChange={(value) => setQuestions(questions.map((item, index) => index === questionIndex ? { ...item, correctOptionIndex: value } : item))} />
        <Input label="Points" type="number" min="1" value={question.marks} onChange={(value) => setQuestions(questions.map((item, index) => index === questionIndex ? { ...item, marks: value } : item))} />
        <Input label="Negative marks" type="number" min="0" step="0.25" value={question.negativeMarks} onChange={(value) => setQuestions(questions.map((item, index) => index === questionIndex ? { ...item, negativeMarks: value } : item))} />
        {questions.length > 1 && <button type="button" onClick={() => setQuestions(questions.filter((_item, index) => index !== questionIndex))} className="justify-self-start text-xs font-semibold text-red-700 underline">Remove question</button>}
      </fieldset>)}
      <button type="button" disabled={questions.length >= 100} onClick={() => setQuestions([...questions, { prompt: '', options: ['', '', '', ''], correctOptionIndex: 0, marks: 1, negativeMarks: 0 }])} className="justify-self-start text-sm font-semibold text-forest underline disabled:opacity-50">Add question</button>
      <div className="sm:col-span-2"><ActionButton type="submit">Create test</ActionButton></div>
    </form><p className="mt-3 text-xs text-slate-500">A test may contain up to 100 MCQs. Answer keys are never included in student test responses.</p></Panel>}
    <Panel title={role === 'student' ? 'Available tests' : 'Tests'}>
      {tests.length ? <div className="space-y-3">{tests.map((test) => <div key={test._id} className="flex flex-col justify-between gap-3 rounded-xl bg-slate-50 p-4 sm:flex-row sm:items-center dark:bg-[#223129]"><div><p className="font-semibold">{test.title}</p><p className="mt-1 text-xs text-slate-500">{test.batchId?.name} · {test.subjectId?.name} · {new Date(test.startsAt).toLocaleString()} – {new Date(test.endsAt).toLocaleString()} · {Math.round(test.durationSeconds / 60)} min</p><p className="mt-1 text-sm">{test.instructions}</p><p className="mt-1 text-xs capitalize text-slate-500">{test.status}</p></div><div className="flex flex-wrap gap-2">{role === 'student' && <><ActionButton onClick={() => startTest(test)}>Start / resume</ActionButton><button disabled={!test.resultsVisible} onClick={() => results(test)} className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-50">{test.resultsVisible ? 'My results' : 'Results pending'}</button></>}{role !== 'student' && <ActionButton onClick={() => results(test)}>View results</ActionButton>}{role === 'owner' && <select aria-label={`Set ${test.title} status`} value={test.status} onChange={(event) => updateTest(test, { status: event.target.value })} className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs dark:bg-[#1a2721]">{['draft', 'published', 'closed'].map((status) => <option key={status} value={status}>{status}</option>)}</select>}{role === 'owner' && <button onClick={() => updateTest(test, { resultsVisible: !test.resultsVisible })} className="rounded-lg border border-slate-300 px-2 py-2 text-xs font-semibold">{test.resultsVisible ? 'Hide results' : 'Release results'}</button>}</div></div>)}</div> : <p className="text-sm text-slate-500">No tests are available.</p>}
    </Panel>
    {resultRows.length > 0 && <Panel title={role === 'student' ? 'My completed attempts' : 'Completed test results'}><div className="space-y-2">{resultRows.map((item) => <div key={item.id} className="flex flex-wrap justify-between gap-2 rounded-xl bg-slate-50 p-3 text-sm dark:bg-[#223129]"><span>{item.student?.name || 'My attempt'} · attempt {item.attemptNumber} · {item.status}</span><strong>{item.score} points · {item.correctCount} correct · {item.incorrectCount} incorrect</strong></div>)}</div></Panel>}
    {attempt && <Panel title={attempt.test?.title || 'Test attempt'}>
      {attempt.status === 'in_progress' ? <>
        <p role="timer" className="mb-4 font-semibold">Time remaining: {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</p>
        <div className="space-y-5">{attempt.test.questions.map((item, index) => <fieldset key={item._id} className="rounded-xl border border-slate-200 p-4 dark:border-[#35483e]"><legend className="px-1 font-medium">{index + 1}. {item.prompt}</legend>{item.options.map((option, optionIndex) => <label key={option._id} className="mt-3 flex items-center gap-2 text-sm"><input type="radio" name={`question-${index}`} checked={answers.some((answer) => answer.questionIndex === index && answer.selectedOptionIndex === optionIndex)} onChange={() => chooseAnswer(index, optionIndex)} />{option.text}</label>)}</fieldset>)}</div>
        <div className="mt-5"><ActionButton onClick={submitAttempt}>Submit test</ActionButton></div>
      </> : <p className="text-sm">Status: {attempt.status} · Score: {attempt.score ?? 'Results pending'}{attempt.correctCount !== undefined ? ` · ${attempt.correctCount} correct · ${attempt.incorrectCount} incorrect` : ''}</p>}
    </Panel>}
  </PageFrame>;
}

export default function Phase2Page({ section }) {
  const { user } = useAuth();
  if (!['owner', 'teacher', 'student'].includes(user.role) || !moduleInfo[section]) return <div role="alert" className="p-6">This page is not available for your account.</div>;
  if (section === 'attendance') return <AttendancePage role={user.role} />;
  if (section === 'fees') return <FeesPage role={user.role} />;
  if (section === 'materials') return <MaterialPage role={user.role} />;
  if (section === 'assignments') return <AssignmentPage role={user.role} />;
  return <TestPage role={user.role} />;
}
