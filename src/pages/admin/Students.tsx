import React, { useEffect, useState, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { Student, Class, Profile } from '../../types';
import { 
  Plus, 
  Search, 
  Upload, 
  Download, 
  MoreVertical, 
  Edit2, 
  Trash2, 
  X,
  Loader2,
  FileSpreadsheet,
  ChevronLeft,
  ChevronRight,
  CheckSquare,
  Square,
  User,
  UserRound,
  BookOpen,
  School,
  ClipboardList
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { generateAdmissionNumber, escapeCsvCell } from '../../lib/utils';
import Papa from 'papaparse';
import { useAuth } from '../../context/AuthContext';

export default function Students() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const isExamOfficer = profile?.role === 'exam_officer';
  const canManage = isAdmin || isExamOfficer;
  
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [teachers, setTeachers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedClass, setSelectedClass] = useState<string>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [selectedStudents, setSelectedStudents] = useState<number[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 15;

  const [formData, setFormData] = useState({
    first_name: '',
    last_name: '',
    middle_name: '',
    gender: 'Male' as const,
    class_id: '',
    admission_number: '',
    parent_name: '',
    parent_contact: '',
    address: '',
    status: 'Active' as 'Active' | 'Graduated' | 'Withdrawn'
  });

  useEffect(() => {
    if (profile) {
      fetchData();
    }
  }, [profile]);

  async function fetchData() {
    try {
      let studentsQuery = supabase.from('students').select('*, class:classes!class_id(*)').order('first_name', { ascending: true }).order('last_name', { ascending: true });
      let classesQuery = supabase.from('classes').select('*').order('class_name');
      let teachersQuery = supabase.from('profiles').select('*').eq('role', 'teacher').order('name');

      if (profile?.role === 'teacher') {
        // Fetch teacher's assigned classes
        // 1. Direct Form Teacher assignment
        const { data: directClasses } = await supabase
          .from('classes')
          .select('id')
          .eq('teacher_id', profile.id);

        // 2. Assignment via teacher_classes pivot table
        const { data: assignedClasses } = await supabase
          .from('teacher_classes')
          .select('class_id')
          .eq('teacher_id', profile.id);

        // 3. Assignment via subjects taught in classes
        const { data: teacherSubjects } = await supabase
          .from('teacher_subjects')
          .select('subject_id')
          .eq('teacher_id', profile.id);
        
        const teacherSubjectIds = teacherSubjects?.map(ts => ts.subject_id) || [];
        
        let subjectClassIds: number[] = [];
        if (teacherSubjectIds.length > 0) {
          const { data: scData } = await supabase
            .from('class_subjects')
            .select('class_id')
            .in('subject_id', teacherSubjectIds);
          subjectClassIds = scData?.map(cs => cs.class_id) || [];
        }

        const classIds = Array.from(new Set([
          ...(directClasses?.map(c => c.id) || []),
          ...(assignedClasses?.map(c => c.class_id) || []),
          ...subjectClassIds
        ]));

        if (classIds.length > 0) {
          studentsQuery = studentsQuery.in('class_id', classIds);
          classesQuery = classesQuery.in('id', classIds);
        } else {
          // If no classes assigned, return empty list
          setStudents([]);
          setClasses([]);
          setTeachers([]);
          setLoading(false);
          return;
        }
      }

      const [studentsRes, classesRes, teachersRes] = await Promise.all([
        studentsQuery,
        classesQuery,
        teachersQuery
      ]);

      if (studentsRes.error) throw studentsRes.error;
      if (classesRes.error) throw classesRes.error;
      if (teachersRes.error) throw teachersRes.error;

      setStudents(studentsRes.data || []);
      setClasses(classesRes.data || []);
      setTeachers(teachersRes.data || []);
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setIsSubmitting(true);

    const trimmedPayload = {
      first_name: formData.first_name.trim(),
      last_name: formData.last_name.trim(),
      middle_name: formData.middle_name.trim(),
      gender: formData.gender,
      class_id: formData.class_id ? parseInt(formData.class_id) : null,
      admission_number: formData.admission_number.trim(),
      parent_name: formData.parent_name.trim(),
      parent_contact: formData.parent_contact.trim(),
      address: formData.address.trim(),
      status: formData.status,
    };

    if (!trimmedPayload.first_name || !trimmedPayload.last_name || !trimmedPayload.admission_number) {
      toast.error('Admission number, first name, and last name are required.');
      setIsSubmitting(false);
      return;
    }

    try {
      if (editingStudent) {
        const { error } = await supabase
          .from('students')
          .update(trimmedPayload)
          .eq('id', editingStudent.id);

        if (error) throw error;
        toast.success('Student updated successfully');
      } else {
        const { error } = await supabase.from('students').insert([trimmedPayload]);

        if (error) throw error;
        toast.success('Student added successfully');
      }

      setIsModalOpen(false);
      setEditingStudent(null);
      setFormData({
        first_name: '',
        last_name: '',
        middle_name: '',
        gender: 'Male',
        class_id: '',
        admission_number: '',
        parent_name: '',
        parent_contact: '',
        address: '',
        status: 'Active',
      });
      fetchData();
    } catch (error: any) {
      if (error?.code === '23505') {
        toast.error('This admission number already exists. Please use a unique admission number.');
      } else {
        toast.error(error.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  const handleEdit = (student: Student) => {
    setEditingStudent(student);
    setFormData({
      first_name: student.first_name,
      last_name: student.last_name,
      middle_name: student.middle_name || '',
      gender: student.gender as any,
      class_id: student.class_id?.toString() || '',
      admission_number: student.admission_number || '',
      parent_name: student.parent_name || '',
      parent_contact: student.parent_contact || '',
      address: student.address || '',
      status: student.status || 'Active',
    });
    setIsModalOpen(true);
  };

  async function handleBulkUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        const data = results.data as any[];
        setIsSubmitting(true);

        try {
          const classMap = new Map<string, number>();
          classes.forEach(c => {
            classMap.set(c.class_name.trim().toLowerCase(), c.id);
          });

          const seenAdmissions = new Set(
            students.map(s => (s.admission_number || '').trim().toLowerCase())
          );

          let skippedCount = 0;
          const studentsToInsert: any[] = [];

          for (const row of data) {
            const firstName = String(row.first_name || '').trim();
            const lastName = String(row.last_name || '').trim();
            if (!firstName || !lastName) {
              skippedCount++;
              continue;
            }

            let adm = String(row.admission_number || '').trim();
            while (!adm || seenAdmissions.has(adm.toLowerCase())) {
              adm = generateAdmissionNumber();
            }
            seenAdmissions.add(adm.toLowerCase());

            let resolvedClassId: number | null = null;
            if (row.class_id && !Number.isNaN(Number(row.class_id))) {
              resolvedClassId = Number(row.class_id);
            } else if (row.class_name) {
              resolvedClassId = classMap.get(String(row.class_name).trim().toLowerCase()) ?? null;
            }

            const rawGender = String(row.gender || '').trim();
            const normalizedGender = rawGender === 'Female' || rawGender === 'Other' ? rawGender : 'Male';

            studentsToInsert.push({
              first_name: firstName,
              last_name: lastName,
              middle_name: String(row.middle_name || '').trim(),
              gender: normalizedGender,
              class_id: resolvedClassId,
              admission_number: adm,
              parent_name: String(row.parent_name || '').trim(),
              parent_contact: String(row.parent_contact || '').trim(),
              address: String(row.address || '').trim(),
              status: 'Active',
            });
          }

          if (studentsToInsert.length === 0) {
            toast.error('No valid rows found. Ensure first_name and last_name columns are populated.');
            return;
          }

          const { error } = await supabase.from('students').insert(studentsToInsert);
          if (error) throw error;

          toast.success(
            skippedCount > 0
              ? `${studentsToInsert.length} students uploaded (${skippedCount} invalid rows skipped)`
              : `${studentsToInsert.length} students uploaded successfully`
          );
          setIsBulkModalOpen(false);
          fetchData();
        } catch (error: any) {
          toast.error(error.message);
        } finally {
          setIsSubmitting(false);
          if (fileInputRef.current) {
            fileInputRef.current.value = '';
          }
        }
      }
    });
  }

  const downloadTemplate = () => {
    const headers = ['admission_number', 'first_name', 'last_name', 'middle_name', 'gender', 'class_name', 'parent_name', 'parent_contact', 'address'];
    const csv = headers.join(',') + '\nADM/2025/001,John,Doe,Smith,Male,JSS 1,Jane Doe,08012345678,123 School Road';
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('hidden', '');
    a.setAttribute('href', url);
    a.setAttribute('download', 'student_template.csv');
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  };

  const handleExport = () => {
    const dataToExport = filteredStudents.map(s => ({
      'Admission Number': escapeCsvCell(s.admission_number),
      'First Name': escapeCsvCell(s.first_name),
      'Last Name': escapeCsvCell(s.last_name),
      'Middle Name': escapeCsvCell(s.middle_name || ''),
      'Gender': escapeCsvCell(s.gender),
      'Class': escapeCsvCell(s.class?.class_name || 'Unassigned'),
      'Parent Name': escapeCsvCell(s.parent_name || ''),
      'Parent Contact': escapeCsvCell(s.parent_contact || ''),
      'Address': escapeCsvCell(s.address || '')
    }));

    const csv = Papa.unparse(dataToExport);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    const filename = selectedClass === 'all' ? 'all_students.csv' : `students_${classes.find(c => c.id.toString() === selectedClass)?.class_name || 'class'}.csv`;
    link.setAttribute('download', filename);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState(false);
  const [studentToDelete, setStudentToDelete] = useState<number | null>(null);

  async function deleteStudent(id: number) {
    if (!canManage) {
      toast.error('Only administrators and exam officers can delete students');
      return;
    }
    
    setIsSubmitting(true);
    try {
      const { error } = await supabase.from('students').delete().eq('id', id);
      if (error) throw error;
      toast.success('Student deleted');
      if (editingStudent?.id === id) {
        setIsModalOpen(false);
        setEditingStudent(null);
      }
      setIsDeleteModalOpen(false);
      setStudentToDelete(null);
      fetchData();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleBulkDelete() {
    if (!canManage) {
      toast.error('Only administrators and exam officers can delete students');
      return;
    }
    if (selectedStudents.length === 0) return;
    setIsBulkDeleteModalOpen(true);
  }

  async function confirmBulkDelete() {
    setIsSubmitting(true);
    try {
      // Delete students and their related records if they exist
      // Note: CASCADE should handle this in DB, but we do it manually to be safe or if not set
      const { error } = await supabase.from('students').delete().in('id', selectedStudents);
      if (error) throw error;
      
      toast.success(`${selectedStudents.length} students deleted permanently`);
      setSelectedStudents([]);
      setIsBulkDeleteModalOpen(false);
      fetchData();
    } catch (error: any) {
      console.error('Bulk delete error:', error);
      toast.error(error.message || 'Failed to delete students. Some students might have existing records that prevent deletion.');
    } finally {
      setIsSubmitting(false);
    }
  }

  const toggleSelectAll = () => {
    if (selectedStudents.length === filteredStudents.length) {
      setSelectedStudents([]);
    } else {
      setSelectedStudents(filteredStudents.map(s => s.id));
    }
  };

  const toggleSelectStudent = (id: number) => {
    if (selectedStudents.includes(id)) {
      setSelectedStudents(selectedStudents.filter(sid => sid !== id));
    } else {
      setSelectedStudents([...selectedStudents, id]);
    }
  };

  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [selectedStudentForDetail, setSelectedStudentForDetail] = useState<Student | null>(null);
  const [studentResults, setStudentResults] = useState<any[]>([]);
  const [loadingResults, setLoadingResults] = useState(false);

  const handleViewDetail = async (student: Student) => {
    setSelectedStudentForDetail(student);
    setIsDetailModalOpen(true);
    setLoadingResults(true);
    try {
      const { data, error } = await supabase
        .from('results')
        .select('*, subject:subjects(*)')
        .eq('student_id', student.id)
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      setStudentResults(data || []);
    } catch (error: any) {
      toast.error('Failed to fetch student results');
    } finally {
      setLoadingResults(false);
    }
  };

  const filteredStudents = students.filter(s => {
    const matchesSearch = `${s.first_name} ${s.last_name} ${s.admission_number}`.toLowerCase().includes(search.toLowerCase());
    const matchesClass = selectedClass === 'all' || s.class_id?.toString() === selectedClass;
    const isNotGraduated = s.status !== 'Graduated';
    return matchesSearch && matchesClass && isNotGraduated;
  });

  const totalPages = Math.ceil(filteredStudents.length / itemsPerPage);
  const paginatedStudents = filteredStudents.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  return (
    <div className="space-y-6 pb-8">
      <Toaster position="top-right" />
      
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">Students Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">Manage active student records, class assignments, and admissions.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {canManage && selectedStudents.length > 0 && (
            <button 
              onClick={handleBulkDelete}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-100 transition-colors text-xs font-semibold"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Selected ({selectedStudents.length})
            </button>
          )}
          {canManage && (
            <>
              <button 
                onClick={() => setIsBulkModalOpen(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors text-xs font-semibold"
              >
                <Upload className="w-3.5 h-3.5" />
                Bulk Upload
              </button>
              <button 
                onClick={handleExport}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button 
                onClick={() => {
                  setEditingStudent(null);
                  setFormData({
                    first_name: '',
                    last_name: '',
                    middle_name: '',
                    gender: 'Male',
                    class_id: '',
                    admission_number: '',
                    parent_name: '',
                    parent_contact: '',
                    address: '',
                    status: 'Active',
                  });
                  setIsModalOpen(true);
                }}
                className="flex items-center gap-1.5 px-4 py-2 bg-[#1B4FD8] text-white rounded-lg hover:bg-[#1846C2] transition-colors text-xs font-semibold"
              >
                <Plus className="w-4 h-4" />
                Add Student
              </button>
            </>
          )}
        </div>
      </header>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row items-center gap-3.5 bg-slate-50/70">
          <div className="relative flex-1 w-full max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name or admission number..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full pl-9 pr-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none transition-all"
            />
          </div>
          <div className="w-full md:w-52">
            <select
              value={selectedClass}
              onChange={(e) => {
                setSelectedClass(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none transition-all"
            >
              <option value="all">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id.toString()}>
                  {c.class_name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left tabular-nums">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200">
              <tr>
                {canManage && (
                  <th className="px-6 py-3.5 font-semibold w-12">
                    <button onClick={toggleSelectAll} className="p-1 hover:bg-slate-200 rounded transition-colors">
                      {selectedStudents.length === filteredStudents.length && filteredStudents.length > 0 ? (
                        <CheckSquare className="w-4 h-4 text-[#1B4FD8]" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400" />
                      )}
                    </button>
                  </th>
                )}
                <th className="px-6 py-3.5 font-semibold">Admission No</th>
                <th className="px-6 py-3.5 font-semibold">Student Name</th>
                <th className="px-6 py-3.5 font-semibold">Class</th>
                <th className="px-6 py-3.5 font-semibold">Gender</th>
                <th className="px-6 py-3.5 font-semibold">Status</th>
                <th className="px-6 py-3.5 font-semibold">Parent Contact</th>
                {canManage && <th className="px-6 py-3.5 font-semibold text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                [1,2,3,4,5].map(i => (
                  <tr key={i}>
                    <td colSpan={canManage ? 8 : 6} className="px-6 py-4"><div className="h-5 bg-slate-100 rounded-md w-full"></div></td>
                  </tr>
                ))
              ) : paginatedStudents.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 8 : 6} className="px-6 py-12 text-center text-sm text-slate-500">No students found matching your filter.</td>
                </tr>
              ) : (
                paginatedStudents.map((student) => (
                  <tr key={student.id} className={`hover:bg-slate-50/70 transition-colors ${selectedStudents.includes(student.id) ? 'bg-blue-50/40' : ''}`}>
                    {canManage && (
                      <td className="px-6 py-3.5">
                        <button onClick={() => toggleSelectStudent(student.id)} className="p-1 hover:bg-slate-200 rounded transition-colors">
                          {selectedStudents.includes(student.id) ? (
                            <CheckSquare className="w-4 h-4 text-[#1B4FD8]" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-300" />
                          )}
                        </button>
                      </td>
                    )}
                    <td className="px-6 py-3.5 font-mono text-xs text-[#1B4FD8] font-semibold">{student.admission_number}</td>
                    <td className="px-6 py-3.5">
                      <button 
                        onClick={() => handleViewDetail(student)}
                        className="text-left group"
                      >
                        <div className="font-semibold text-sm text-[#1E293B] group-hover:text-[#1B4FD8] transition-colors">{student.first_name} {student.last_name}</div>
                        {student.middle_name && <div className="text-xs text-slate-500">{student.middle_name}</div>}
                      </button>
                    </td>
                    <td className="px-6 py-3.5 text-sm text-slate-700 font-medium">
                      {student.class?.class_name || 'Unassigned'}
                    </td>
                    <td className="px-6 py-3.5 text-sm text-slate-600">{student.gender}</td>
                    <td className="px-6 py-3.5">
                      <span className={`px-2 py-0.5 rounded-md text-xs font-semibold border ${
                        student.status === 'Withdrawn' 
                          ? 'bg-rose-50 text-rose-700 border-rose-200' 
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}>
                        {student.status || 'Active'}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 text-xs font-mono text-slate-600">{student.parent_contact || '—'}</td>
                    {canManage && (
                      <td className="px-6 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button 
                            onClick={() => handleEdit(student)}
                            className="p-1.5 text-slate-400 hover:text-[#1B4FD8] hover:bg-blue-50 rounded-lg transition-colors"
                            title="Edit Student"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button 
                            onClick={() => {
                              setStudentToDelete(student.id);
                              setIsDeleteModalOpen(true);
                            }}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                            title="Delete Student"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-6 py-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50 tabular-nums">
          <p className="text-xs text-slate-500">
            Showing <span className="font-semibold text-[#1E293B]">{filteredStudents.length === 0 ? 0 : (currentPage - 1) * itemsPerPage + 1}</span> to <span className="font-semibold text-[#1E293B]">{Math.min(currentPage * itemsPerPage, filteredStudents.length)}</span> of <span className="font-semibold text-[#1E293B]">{filteredStudents.length}</span> students
          </p>
          <div className="flex items-center gap-1.5">
            <button 
              disabled={currentPage === 1}
              onClick={() => setCurrentPage(prev => prev - 1)}
              className="p-1.5 border border-slate-200 rounded-lg hover:bg-white disabled:opacity-50 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1">
              {[...Array(totalPages)].map((_, i) => (
                <button
                  key={i}
                  onClick={() => setCurrentPage(i + 1)}
                  className={`w-7 h-7 rounded-lg text-xs font-semibold transition-colors ${
                    currentPage === i + 1 ? 'bg-[#1B4FD8] text-white' : 'hover:bg-white text-slate-600'
                  }`}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            <button 
              disabled={currentPage === totalPages || totalPages === 0}
              onClick={() => setCurrentPage(prev => prev + 1)}
              className="p-1.5 border border-slate-200 rounded-lg hover:bg-white disabled:opacity-50 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Student Detail Modal */}
      {isDetailModalOpen && selectedStudentForDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl overflow-hidden max-h-[90vh] flex flex-col border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h2 className="text-lg font-bold text-[#1E293B]">Student Profile</h2>
              <button onClick={() => setIsDetailModalOpen(false)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-200/60"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 overflow-y-auto tabular-nums">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Personal Info */}
                <div className="space-y-5">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Personal Information</h3>
                    <div className="space-y-3">
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 bg-blue-50 rounded-lg flex items-center justify-center text-[#1B4FD8] shrink-0">
                          <User className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Full Name</p>
                          <p className="text-sm text-[#1E293B] font-semibold">{selectedStudentForDetail.first_name} {selectedStudentForDetail.middle_name} {selectedStudentForDetail.last_name}</p>
                        </div>
                      </div>
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 bg-slate-100 rounded-lg flex items-center justify-center text-slate-700 shrink-0">
                          <CheckSquare className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Admission Number</p>
                          <p className="text-sm text-[#1E293B] font-mono font-semibold">{selectedStudentForDetail.admission_number}</p>
                        </div>
                      </div>
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 bg-emerald-50 rounded-lg flex items-center justify-center text-[#16A34A] shrink-0">
                          <School className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Class</p>
                          <p className="text-sm text-[#1E293B] font-semibold">{selectedStudentForDetail.class?.class_name || 'Unassigned'}</p>
                        </div>
                      </div>
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 bg-slate-100 rounded-lg flex items-center justify-center text-slate-600 shrink-0">
                          <Square className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Gender</p>
                          <p className="text-sm text-[#1E293B] font-semibold">{selectedStudentForDetail.gender}</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Contact Information</h3>
                    <div className="space-y-3">
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 bg-amber-50 rounded-lg flex items-center justify-center text-amber-600 shrink-0">
                          <UserRound className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Parent/Guardian Name</p>
                          <p className="text-sm text-[#1E293B] font-semibold">{selectedStudentForDetail.parent_name || 'N/A'}</p>
                        </div>
                      </div>
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 bg-blue-50 rounded-lg flex items-center justify-center text-[#1B4FD8] shrink-0">
                          <ClipboardList className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Parent Contact</p>
                          <p className="text-sm text-[#1E293B] font-mono font-semibold">{selectedStudentForDetail.parent_contact || 'N/A'}</p>
                        </div>
                      </div>
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 bg-slate-100 rounded-lg flex items-center justify-center text-slate-600 shrink-0">
                          <Edit2 className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Address</p>
                          <p className="text-sm text-[#1E293B] font-medium">{selectedStudentForDetail.address || 'N/A'}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Academic Results */}
                <div className="flex flex-col">
                  <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Academic Performance</h3>
                  <div className="flex-1 bg-slate-50 rounded-xl border border-slate-200 p-4 overflow-y-auto max-h-[400px]">
                    {loadingResults ? (
                      <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-2 py-8">
                        <Loader2 className="w-5 h-5 animate-spin text-[#1B4FD8]" />
                        <p className="text-xs font-medium">Loading results...</p>
                      </div>
                    ) : studentResults.length === 0 ? (
                      <div className="flex flex-col items-center justify-center h-full text-slate-400 py-12">
                        <BookOpen className="w-7 h-7 mb-2 opacity-30" />
                        <p className="text-xs">No results recorded yet.</p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {studentResults.map((result) => {
                          const computedTotal =
                            Number(result.assgnt1_score || 0) +
                            Number(result.assgnt2_score || 0) +
                            Number(result.ca1_score || 0) +
                            Number(result.ca2_score || 0) +
                            Number(result.exam_score || 0);
                          const displayTotal = computedTotal || result.total_score || 0;
                          return (
                            <div key={result.id} className="bg-white p-3 rounded-lg border border-slate-200">
                              <div className="flex justify-between items-start mb-2">
                                <div>
                                  <p className="text-sm font-semibold text-[#1E293B]">{result.subject?.subject_name}</p>
                                  <p className="text-[11px] text-slate-500">{result.term} Term · {result.session}</p>
                                </div>
                                <div className={`px-2 py-0.5 rounded-md text-xs font-semibold border ${
                                  displayTotal >= 70 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                                  displayTotal >= 50 ? 'bg-blue-50 text-[#1B4FD8] border-blue-200' :
                                  'bg-amber-50 text-amber-700 border-amber-200'
                                }`}>
                                  {displayTotal}%
                                </div>
                              </div>
                              <div className="grid grid-cols-5 gap-1.5 text-[11px] font-medium text-slate-600">
                                <div className="bg-slate-50 p-1 rounded text-center">A1: {result.assgnt1_score || 0}</div>
                                <div className="bg-slate-50 p-1 rounded text-center">A2: {result.assgnt2_score || 0}</div>
                                <div className="bg-slate-50 p-1 rounded text-center">T1: {result.ca1_score}</div>
                                <div className="bg-slate-50 p-1 rounded text-center">T2: {result.ca2_score}</div>
                                <div className="bg-slate-50 p-1 rounded text-center">EX: {result.exam_score}</div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                onClick={() => setIsDetailModalOpen(false)}
                className="px-5 py-2 bg-[#1E293B] text-white rounded-lg text-xs font-semibold hover:bg-slate-800 transition-colors"
              >
                Close Profile
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Student Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl overflow-hidden border border-slate-200 max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h2 className="text-lg font-bold text-[#1E293B]">{editingStudent ? 'Edit Student' : 'Add New Student'}</h2>
              <button onClick={() => setIsModalOpen(false)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-200/60"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4 overflow-y-auto">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Admission Number</label>
                <input
                  required
                  type="text"
                  value={formData.admission_number}
                  onChange={(e) => setFormData({...formData, admission_number: e.target.value})}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none font-mono"
                  placeholder="e.g. ADM/2024/001"
                />
                {editingStudent && (
                  <p className="text-[11px] text-amber-600 mt-1">
                    Note: Changing this updates the admission number used by the student to sign in.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">First Name</label>
                <input
                  required
                  type="text"
                  value={formData.first_name}
                  onChange={(e) => setFormData({...formData, first_name: e.target.value})}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Last Name</label>
                <input
                  required
                  type="text"
                  value={formData.last_name}
                  onChange={(e) => setFormData({...formData, last_name: e.target.value})}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Middle Name</label>
                <input
                  type="text"
                  value={formData.middle_name}
                  onChange={(e) => setFormData({...formData, middle_name: e.target.value})}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Gender</label>
                <select
                  value={formData.gender}
                  onChange={(e) => setFormData({...formData, gender: e.target.value as any})}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Status</label>
                <select
                  value={formData.status}
                  onChange={(e) => setFormData({...formData, status: e.target.value as any})}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
                >
                  <option value="Active">Active</option>
                  <option value="Withdrawn">Withdrawn</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Class</label>
                <select
                  value={formData.class_id}
                  onChange={(e) => setFormData({...formData, class_id: e.target.value})}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
                >
                  <option value="">Select Class</option>
                  {classes.map(c => <option key={c.id} value={c.id}>{c.class_name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Parent Name</label>
                <input
                  type="text"
                  value={formData.parent_name}
                  onChange={(e) => setFormData({...formData, parent_name: e.target.value})}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Parent Contact</label>
                <input
                  type="text"
                  value={formData.parent_contact}
                  onChange={(e) => setFormData({...formData, parent_contact: e.target.value})}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Address</label>
                <textarea
                  value={formData.address}
                  onChange={(e) => setFormData({...formData, address: e.target.value})}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none h-20"
                ></textarea>
              </div>
              <div className="md:col-span-2 flex justify-between items-center pt-2 border-t border-slate-100">
                {editingStudent && canManage && (
                  <button
                    type="button"
                    onClick={() => {
                      setStudentToDelete(editingStudent.id);
                      setIsDeleteModalOpen(true);
                    }}
                    className="px-3.5 py-2 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors flex items-center gap-1.5 text-xs font-semibold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Student
                  </button>
                )}
                <div className="flex gap-2.5 ml-auto">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg transition-colors text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-5 py-2 bg-[#1B4FD8] text-white rounded-lg hover:bg-[#1846C2] disabled:opacity-70 flex items-center gap-1.5 text-xs font-semibold"
                  >
                    {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {editingStudent ? 'Update Student' : 'Save Student'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Upload Modal */}
      {isBulkModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h2 className="text-lg font-bold text-[#1E293B]">Bulk Upload Students</h2>
              <button onClick={() => setIsBulkModalOpen(false)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-200/60"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-7 text-center">
              <div className="w-12 h-12 bg-blue-50 border border-blue-100 rounded-xl flex items-center justify-center mx-auto mb-4">
                <FileSpreadsheet className="w-6 h-6 text-[#1B4FD8]" />
              </div>
              <h3 className="text-base font-semibold text-[#1E293B] mb-1.5">Upload CSV File</h3>
              <p className="text-xs text-slate-500 mb-5 leading-relaxed">
                Include columns: admission_number, first_name, last_name, middle_name, gender, class_name, parent_name, parent_contact, address.
              </p>
              
              <div className="flex flex-col gap-3">
                <button
                  onClick={downloadTemplate}
                  className="flex items-center justify-center gap-1.5 text-xs text-[#1B4FD8] font-semibold hover:underline mb-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download CSV Template
                </button>
                
                <input
                  type="file"
                  accept=".csv"
                  ref={fileInputRef}
                  onChange={handleBulkUpload}
                  className="hidden"
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isSubmitting}
                  className="w-full py-2.5 bg-[#1B4FD8] text-white rounded-lg hover:bg-[#1846C2] flex items-center justify-center gap-2 text-sm font-semibold disabled:opacity-70"
                >
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  Select CSV File
                </button>
              </div>
              
              <button
                onClick={() => setIsBulkModalOpen(false)}
                className="mt-4 text-xs font-medium text-slate-500 hover:text-slate-700"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {isDeleteModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-slate-200">
            <div className="p-6 text-center">
              <div className="w-12 h-12 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-center mx-auto mb-4">
                <Trash2 className="w-6 h-6 text-rose-600" />
              </div>
              <h3 className="text-lg font-bold text-[#1E293B] mb-1.5">Delete Student?</h3>
              <p className="text-sm text-slate-500 mb-6">
                This permanently deletes this student record. This action cannot be undone.
              </p>
              <div className="flex gap-2.5">
                <button
                  onClick={() => {
                    setIsDeleteModalOpen(false);
                    setStudentToDelete(null);
                  }}
                  className="flex-1 px-4 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg transition-colors text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  onClick={() => studentToDelete && deleteStudent(studentToDelete)}
                  disabled={isSubmitting}
                  className="flex-1 px-4 py-2 bg-rose-600 text-white rounded-lg hover:bg-rose-700 disabled:opacity-70 flex items-center justify-center gap-1.5 text-xs font-semibold"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Delete Confirmation Modal */}
      {isBulkDeleteModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-slate-200">
            <div className="p-6 text-center">
              <div className="w-12 h-12 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-center mx-auto mb-4">
                <Trash2 className="w-6 h-6 text-rose-600" />
              </div>
              <h3 className="text-lg font-bold text-[#1E293B] mb-1.5">Bulk Delete Students?</h3>
              <p className="text-sm text-slate-500 mb-6">
                You are about to permanently delete <span className="font-semibold text-rose-600">{selectedStudents.length}</span> students and their associated records.
              </p>
              <div className="flex gap-2.5">
                <button
                  onClick={() => setIsBulkDeleteModalOpen(false)}
                  className="flex-1 px-4 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg transition-colors text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmBulkDelete}
                  disabled={isSubmitting}
                  className="flex-1 px-4 py-2 bg-rose-600 text-white rounded-lg hover:bg-rose-700 disabled:opacity-70 flex items-center justify-center gap-1.5 text-xs font-semibold"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Confirm Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
