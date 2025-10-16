"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useRouter, useParams, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import dynamic from 'next/dynamic';
import 'react-quill/dist/quill.snow.css'; // Import Quill styles

// Quill styles
const quillStyles = `
  .ql-editor {
    min-height: 150px;
    font-family: inherit;
    font-size: 14px;
    line-height: 1.5;
    color: #334155;
  }
  .ql-toolbar {
    border-top: none;
    border-left: none;
    border-right: none;
    border-bottom: 1px solid #cbd5e1;
    background-color: #f8fafc;
  }
  .ql-container {
    border: none;
  }
  .ql-toolbar .ql-stroke {
    fill: none;
    stroke: #64748b;
  }
  .ql-toolbar .ql-fill {
    fill: #64748b;
    stroke: none;
  }
  .ql-toolbar button:hover .ql-stroke {
    stroke: #334155;
  }
  .ql-toolbar button:hover .ql-fill {
    fill: #334155;
  }
`;
import { 
  ArrowLeft, 
  Clock, 
  AlertCircle, 
  CheckCircle, 
  Upload, 
  X, 
  Plus,
  Eye,
  User,
  Mail,
  Phone,
  MapPin,
  Calendar,
  FileText,
  Tag,
  Users,
  Zap,
  Paperclip,
  Info
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { SessionWrapper } from '@/components/session-wrapper';
import { toast } from '@/hooks/use-toast';
import { getStatusColor, getPriorityColor } from '@/lib/status-colors';

// Dynamically import ReactQuill to avoid SSR issues
const ReactQuill = dynamic(() => import('react-quill'), {
  ssr: false,
  loading: () => <div className="h-32 bg-slate-50 rounded border animate-pulse" />
});

// Format a duration in hours or minutes; templateData.slaService fields seem to be in hours.
function formatDurationFromHours(totalHours: number): string {
  if (!isFinite(totalHours) || totalHours < 0) totalHours = 0;
  const totalMinutes = Math.round(totalHours * 60);
  const minutesPerDay = 24 * 60;
  const days = Math.floor(totalMinutes / minutesPerDay);
  const hours = Math.floor((totalMinutes % minutesPerDay) / 60);
  const minutes = Math.floor(totalMinutes % 60);
  const parts: string[] = [];
  parts.push(`${days} day${days === 1 ? '' : 's'}`);
  if (hours > 0) parts.push(`${hours} hour${hours === 1 ? '' : 's'}`);
  if (minutes > 0) parts.push(`${minutes} minute${minutes === 1 ? '' : 's'}`);
  return parts.join(' ');
}

// Enhanced Rich Text Editor Component with Image Upload
interface User {
  id: number;
  emp_code?: string;
  emp_fname?: string;
  emp_mid?: string;
  emp_lname?: string;
  emp_suffix?: string;
  emp_email?: string;
  emp_cell?: string;
  post_des?: string;
  emp_status?: string;
  department?: string;
  departmentId?: number;
  created_at?: string;
  profile_image?: string;
  description?: string;
  landline_no?: string;
  local_no?: string;
  reportingToId?: number;
  reportingTo?: {
    id: number;
    emp_fname: string;
    emp_lname: string;
    emp_code: string;
  };
  isServiceApprover?: boolean;
  requester_view_permission?: string;
  roles?: string[];
}

interface RichTextEditorProps {
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

const RichTextEditor: React.FC<RichTextEditorProps> = ({ 
  value = '', 
  onChange, 
  placeholder = 'Enter text...', 
  disabled = false,
  className = ''
}) => {
  const [editorKey, setEditorKey] = useState(0);

  // Force re-render when placeholder changes
  useEffect(() => {
    setEditorKey(prev => prev + 1);
  }, [placeholder]);

  // Custom image handler for ReactQuill - converts to base64 for storage in attachments table
  const imageHandler = useCallback(() => {
    const input = document.createElement('input');
    input.setAttribute('type', 'file');
    input.setAttribute('accept', 'image/*');
    input.click();

    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;

      // Check file size (max 5MB for rich text images)
      if (file.size > 5 * 1024 * 1024) {
        toast({
          title: "Image too large",
          description: "Please select an image smaller than 5MB",
          variant: "destructive"
        });
        return;
      }

      try {
        // Convert image to base64 and store in attachments table as binary
        const reader = new FileReader();
        reader.onload = async (e) => {
          const base64Result = e.target?.result as string;
          
          // Create form data for upload
          const formData = new FormData();
          formData.append('files', file);
          formData.append('type', 'inline-image'); // Mark as inline image

          const response = await fetch('/api/attachments', {
            method: 'POST',
            body: formData
          });

          if (response.ok) {
            const result = await response.json();
            const uploadedFile = result.files[0];
            
            // Get the Quill editor instance
            const quill = (document.querySelector(`[data-quill-key="quill-${editorKey}-${placeholder}"] .ql-editor`) as any)?.__quill;
            if (quill) {
              const range = quill.getSelection();
              
              // Use base64 data URL directly in the editor (stored in attachments table as binary)
              quill.insertEmbed(range?.index || 0, 'image', base64Result);
              quill.setSelection((range?.index || 0) + 1);
            }

            toast({
              title: "Image uploaded",
              description: `${file.name} has been stored in attachments database`,
            });
          } else {
            throw new Error('Upload failed');
          }
        };
        
        reader.readAsDataURL(file);
      } catch (error) {
        console.error('Error uploading image:', error);
        toast({
          title: "Upload failed",
          description: "Failed to upload image. Please try again.",
          variant: "destructive"
        });
      }
    };
  }, [editorKey, placeholder]);

  // Enhanced modules with custom image handler
  const modules = useMemo(() => ({
    toolbar: {
      container: [
        [{ 'header': [1, 2, 3, 4, 5, 6, false] }],
        [{ 'font': [] }],
        [{ 'size': ['small', false, 'large', 'huge'] }],
        ['bold', 'italic', 'underline', 'strike'],
        [{ 'color': [] }, { 'background': [] }],
        [{ 'script': 'sub'}, { 'script': 'super' }],
        [{ 'align': [] }],
        [{ 'list': 'ordered'}, { 'list': 'bullet' }],
        [{ 'indent': '-1'}, { 'indent': '+1' }],
        ['blockquote', 'code-block'],
        ['link', 'image', 'video'],
        [{ 'direction': 'rtl' }],
        ['clean']
      ],
      handlers: disabled ? {} : {
        image: imageHandler
      }
    },
    clipboard: {
      matchVisual: false,
    }
  }), [imageHandler, disabled]);

  const formats = [
    'header', 'font', 'size', 'bold', 'italic', 'underline', 'strike',
    'color', 'background', 'script', 'align', 'list', 'bullet', 'indent',
    'blockquote', 'code-block', 'link', 'image', 'video', 'direction'
  ];

  return (
    <div className={`rich-text-editor ${disabled ? 'disabled' : ''} ${className}`}>
      <ReactQuill
        key={`quill-${editorKey}-${placeholder}`}
        data-quill-key={`quill-${editorKey}-${placeholder}`}
        theme="snow"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        readOnly={disabled}
        modules={modules}
        formats={formats}
        style={{
          backgroundColor: disabled ? '#f8fafc' : 'white',
        }}
      />
    </div>
  );
};

// Email Tag Input Component
interface ApproverTagSelectProps {
  selectedApproverIds: string[];
  onChange: (approverIds: string[]) => void;
  users: any[];
  disabled?: boolean;
  placeholder?: string;
}

const ApproverTagSelect: React.FC<ApproverTagSelectProps> = ({ 
  selectedApproverIds, 
  onChange, 
  users,
  disabled = false,
  placeholder = 'Search for approvers...'
}) => {
  const [searchInput, setSearchInput] = useState('');
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  // Get user objects for selected IDs
  const selectedApprovers = selectedApproverIds
    .map(id => users.find(user => String(user.id) === id))
    .filter(Boolean);

  // Filter suggestions based on search input
  useEffect(() => {
    if (searchInput.trim()) {
      const filtered = users
        .filter(user => {
          // Only include users with isServiceApprover flag
          const isApprover = user.isServiceApprover === true;
          const isNotSelected = !selectedApproverIds.includes(String(user.id));
          const matchesSearch = (
            user.emp_fname?.toLowerCase().includes(searchInput.toLowerCase()) ||
            user.emp_lname?.toLowerCase().includes(searchInput.toLowerCase()) ||
            user.emp_email?.toLowerCase().includes(searchInput.toLowerCase()) ||
            user.email?.toLowerCase().includes(searchInput.toLowerCase()) ||
            user.department?.toLowerCase().includes(searchInput.toLowerCase())
          );
          
          return isApprover && isNotSelected && matchesSearch;
        })
        .slice(0, 5);
        
      setSuggestions(filtered);
      setShowSuggestions(true);
    } else {
      setSuggestions([]);
      setShowSuggestions(false);
    }
  }, [searchInput, users, selectedApproverIds]);

  const addApprover = useCallback((user: any) => {
    if (!user) return;
    
    const userIdStr = String(user.id); // Ensure it's a string
    
    if (selectedApproverIds.includes(userIdStr)) {
      setError('Approver already added');
      return;
    }
    
    onChange([...selectedApproverIds, userIdStr]);
    setSearchInput('');
    setSuggestions([]);
    setShowSuggestions(false);
    setError('');
    inputRef.current?.focus();
  }, [selectedApproverIds, onChange]);

  const removeApprover = (userId: string | number) => {
    const userIdStr = String(userId); // Convert to string for consistent comparison
    onChange(selectedApproverIds.filter(id => String(id) !== userIdStr));
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && searchInput.trim()) {
      e.preventDefault();
      if (suggestions.length > 0) {
        addApprover(suggestions[0]);
      }
    }
  };

  return (
    <div className="space-y-3">
      {/* Search Input with + Button */}
      <div className="flex gap-2">
        <div className="flex-1 relative">
          <Input
            ref={inputRef}
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setError('');
            }}
            onKeyDown={handleKeyDown}
            onFocus={() => searchInput.trim() && setShowSuggestions(true)}
            onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
            placeholder={placeholder}
            className="bg-white/70 border-slate-200 focus:border-slate-400"
            disabled={disabled}
          />
          
          {/* Suggestions dropdown */}
          {showSuggestions && (
            <div className="absolute z-10 mt-1 w-full bg-white shadow-lg rounded-md border border-slate-200 max-h-60 overflow-auto">
              {suggestions.length > 0 ? (
                suggestions.map((user) => (
                  <div
                    key={user.id}
                    className="px-4 py-2 hover:bg-slate-50 cursor-pointer flex items-center gap-3"
                    onMouseDown={() => addApprover(user)}
                  >
                    <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center">
                      <User className="h-4 w-4 text-slate-500" />
                    </div>
                    <div>
                      <div className="font-medium">
                        {user.emp_fname || user.name} {user.emp_lname || ''}
                      </div>
                      <div className="text-sm text-slate-500">
                        {user.department} • {user.email}
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="px-4 py-2 text-sm text-slate-500 flex items-center gap-2">
                  <AlertCircle className="h-4 w-4" />
                  No users found matching "{searchInput}"
                </div>
              )}
            </div>
          )}
          
          {error && (
            <p className="text-red-500 text-xs mt-1">{error}</p>
          )}
        </div>
        
     
      </div>
      
      {/* Approver List Below Input */}
      {selectedApprovers.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm text-slate-600">Approvers for this request</p>
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
            <div className="space-y-2">
              {selectedApprovers.map((user) => (
                <div 
                  key={user.id} 
                  className="flex items-center justify-between p-2 bg-white border border-gray-200 rounded"
                >
                  <div className="flex items-center gap-2">
                    <User className="h-4 w-4 text-slate-600" />
                    <span className="text-sm text-slate-700">
                      {user.emp_fname || user.name} {user.emp_lname || ''}
                    </span>
                    <span className="text-xs text-slate-500">
                      ({user.department || 'No department'})
                    </span>
                  </div>
                  {!disabled && (
                    <button
                      type="button"
                      onClick={() => removeApprover(String(user.id))}
                      className="text-red-500 hover:text-red-700 p-1"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface FormField {
  id: string;
  type: string;
  label: string;
  required: boolean;
  placeholder?: string;
  options?: string[];
  technicianOnly: boolean;
  helpText?: string;
  defaultValue?: string | string[];
  readonly?: boolean;
  disabled?: boolean;
}

interface TemplateData {
  id?: string;
  name: string;
  description: string;
  category: string;
  type: 'service' | 'incident';
  fields: FormField[];
  selectedTemplate?: string;
  slaServiceId?: string;
  slaService?: {
    id: string;
    name: string;
    description?: string;
    responseTime: number;
    resolutionDays: number;
    resolutionHours: number;
    resolutionMinutes: number;
    priority: string;
  };
}

interface SLAData {
  id: string;
  name: string;
  description: string;
  resolutionDays: number;
  resolutionHours: number;
  resolutionMinutes: number;
  responseTime: number;
  timeUnit: string;
}

// Enhanced Email Tag Input Component with User Selection
interface EmailTagInputProps {
  emails: string[];
  onChange: (emails: string[]) => void;
  users: any[];
  placeholder?: string;
  disabled?: boolean;
}

const EmailTagInput: React.FC<EmailTagInputProps> = ({ 
  emails, 
  onChange, 
  users,
  placeholder = 'Enter email address or search users...',
  disabled = false 
}) => {
  const [inputValue, setInputValue] = useState('');
  const [error, setError] = useState('');
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showAllUsers, setShowAllUsers] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Enhanced email validation
  const validateEmail = useCallback((email: string) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }, []);

  // Filter user suggestions based on search input
  useEffect(() => {
    if (inputValue.trim()) {
      const filtered = users
        .filter(user => 
          user.emp_email && // Only include users with emails
          !emails.includes(user.emp_email) &&
          (
            user.emp_fname?.toLowerCase().includes(inputValue.toLowerCase()) ||
            user.emp_lname?.toLowerCase().includes(inputValue.toLowerCase()) ||
            user.emp_email?.toLowerCase().includes(inputValue.toLowerCase()) ||
            user.name?.toLowerCase().includes(inputValue.toLowerCase())
          )
        )
        .slice(0, 10); // Show more suggestions
      setSuggestions(filtered);
      setShowSuggestions(true);
      setShowAllUsers(false); // Hide all users when searching
    } else {
      setSuggestions([]);
      setShowSuggestions(false);
    }
  }, [inputValue, users, emails]);

  // Get all available users (not already selected)
  const availableUsers = users.filter(user => 
    user.emp_email && !emails.includes(user.emp_email)
  );

  const addEmail = useCallback((email?: string) => {
    const emailToAdd = email || inputValue.trim();
    if (!emailToAdd) return;
    
    if (!validateEmail(emailToAdd)) {
      setError('Please enter a valid email address');
      return;
    }

    if (emails.includes(emailToAdd)) {
      setError('Email already added');
      return;
    }

    onChange([...emails, emailToAdd]);
    setInputValue('');
    setError('');
    inputRef.current?.focus();
  }, [inputValue, emails, onChange, validateEmail]);

  const addUserEmail = useCallback((user: any) => {
    if (!user || !user.emp_email) return;
    addEmail(user.emp_email);
    setShowSuggestions(false);
    setShowAllUsers(false);
  }, [addEmail]);

  const handleKeyPress = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (suggestions.length > 0) {
        addUserEmail(suggestions[0]);
      } else {
        addEmail();
      }
    }
  }, [addEmail, addUserEmail, suggestions]);

  const removeEmail = useCallback((emailToRemove: string) => {
    onChange(emails.filter(email => email !== emailToRemove));
  }, [emails, onChange]);

  // Handle input focus to show all users dropdown
  const handleInputFocus = () => {
    // Show all users with emails when input is focused
    const usersWithEmails = users.filter(user => user.emp_email);
    
    if (usersWithEmails.length > 0) {
      setShowAllUsers(true);
      setShowSuggestions(false);
    }
  };

  // Handle input blur to hide dropdowns
  const handleInputBlur = () => {
    setTimeout(() => {
      setShowSuggestions(false);
      setShowAllUsers(false);
    }, 200);
  };

  return (
    <div className="space-y-3">
      {/* Email Input with + Button */}
      <div className="flex gap-2">
        <div className="flex-1 relative">
          <Input
            ref={inputRef}
            value={inputValue}
            onChange={(e) => {
              setInputValue(e.target.value);
              setError('');
            }}
            onKeyPress={handleKeyPress}
            onFocus={handleInputFocus}
            onBlur={handleInputBlur}
            placeholder={placeholder}
            type="email"
            className="bg-white/70 border-slate-200 focus:border-slate-400"
            disabled={disabled}
          />

          {/* Search Results dropdown */}
          {showSuggestions && suggestions.length > 0 && (
            <div className="absolute z-10 mt-1 w-full bg-white shadow-lg rounded-md border border-slate-200 max-h-60 overflow-auto">
              <div className="px-3 py-2 text-xs text-slate-500 bg-slate-50 border-b">
                Search Results ({suggestions.length})
              </div>
              {suggestions.map((user) => (
                <div
                  key={user.id}
                  className="px-4 py-3 hover:bg-slate-50 cursor-pointer flex items-center gap-3 border-b border-slate-100 last:border-b-0"
                  onMouseDown={() => addUserEmail(user)}
                >
                  <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center">
                    <Mail className="h-4 w-4 text-slate-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-slate-900 truncate">
                      {user.emp_fname || user.name} {user.emp_lname || ''}
                    </div>
                    <div className="text-sm text-slate-500 truncate">
                      {user.emp_email}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* All Users dropdown */}
          {showAllUsers && users.filter(user => user.emp_email).length > 0 && (
            <div className="absolute z-10 mt-1 w-full bg-white shadow-lg rounded-md border border-slate-200 max-h-60 overflow-auto">
              <div className="px-3 py-2 text-xs text-slate-500 bg-slate-50 border-b sticky top-0">
                Select User ({users.filter(user => user.emp_email).length} users)
              </div>
              {users.filter(user => user.emp_email).map((user) => (
                <div
                  key={user.id}
                  className={`px-4 py-3 hover:bg-slate-50 cursor-pointer flex items-center gap-3 border-b border-slate-100 last:border-b-0 ${
                    emails.includes(user.emp_email) ? 'bg-blue-50 border-l-4 border-l-blue-500' : ''
                  }`}
                  onMouseDown={() => addUserEmail(user)}
                >
                  <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center">
                    <Mail className="h-4 w-4 text-slate-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-slate-900 truncate">
                      {user.emp_fname || user.name} {user.emp_lname || ''}
                    </div>
                    <div className="text-sm text-slate-500 truncate">
                      {user.emp_email}
                    </div>
                  </div>
                  {emails.includes(user.emp_email) && (
                    <div className="text-blue-600 text-xs font-medium">
                      ✓ Selected
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {error && (
            <p className="text-red-500 text-xs mt-1">{error}</p>
          )}
        </div>
        
        
      </div>
      
      {/* Email List Below Input */}
      {emails.length > 0 && (
        <div className="space-y-2">
         
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 max-h-40 overflow-y-auto">
            <div className="space-y-2">
              {emails.map((email, index) => {
                const user = users.find(u => u.emp_email === email);
                return (
                  <div 
                    key={index} 
                    className="flex items-center justify-between p-2 bg-white border border-gray-200 rounded"
                  >
                    <div className="flex items-center gap-2">
                      <Mail className="h-4 w-4 text-slate-600" />
                      <div>
                        <span className="text-sm text-slate-700">{email}</span>
                        {user && (
                          <div className="text-xs text-slate-500">
                            {user.emp_fname || user.name} {user.emp_lname || ''}
                          </div>
                        )}
                      </div>
                    </div>
                    {!disabled && (
                      <button
                        type="button"
                        onClick={() => removeEmail(email)}
                        className="text-red-500 hover:text-red-700 p-1"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// Editable Name Select Component for Technicians
const EditableNameSelect: React.FC<{
  value: string;
  onChange: (value: string) => void;
  onUserSelect?: (userId: number, userName: string) => void; // Add callback for user selection
  users: any[];
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
}> = ({ value, onChange, onUserSelect, users, disabled = false, required = false, placeholder = "Type name or select from dropdown" }) => {
  const [searchInput, setSearchInput] = useState(value || '');
  const [showDropdown, setShowDropdown] = useState(false);
  const [filteredUsers, setFilteredUsers] = useState(users);
  
  useEffect(() => {
    if (searchInput) {
      const filtered = users.filter(user => {
        const fullName = `${user.emp_fname || ''} ${user.emp_lname || ''}`.trim().toLowerCase();
        return fullName.includes(searchInput.toLowerCase()) ||
               (user.emp_email || '').toLowerCase().includes(searchInput.toLowerCase()) ||
               (user.department || '').toLowerCase().includes(searchInput.toLowerCase());
      });
      setFilteredUsers(filtered);
    } else {
      setFilteredUsers(users);
    }
  }, [searchInput, users]);
  
  useEffect(() => {
    setSearchInput(value || '');
  }, [value]);
  
  return (
    <div className="relative">
      <Input
        placeholder={placeholder}
        value={searchInput}
        onChange={(e) => {
          setSearchInput(e.target.value);
          onChange(e.target.value);
        }}
        onFocus={() => setShowDropdown(true)}
        onBlur={() => setTimeout(() => setShowDropdown(false), 200)}
        disabled={disabled}
        required={required}
        className={`w-full bg-white/70 border-slate-200 focus:border-slate-400 ${disabled ? 'opacity-60 cursor-not-allowed bg-gray-100' : ''}`}
      />
      
      {/* Clear button - shows when focused and has value */}
      {showDropdown && searchInput && !disabled && (
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault(); // Prevent input from losing focus
            const buttonElement = e.currentTarget;
            setSearchInput('');
            onChange('');
            // Keep dropdown open by maintaining focus
            setTimeout(() => {
              const input = buttonElement.parentElement?.querySelector('input') as HTMLInputElement;
              if (input) {
                input.focus();
              }
            }, 0);
          }}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors z-20"
          title="Clear field"
        >
          <X className="h-4 w-4" />
        </button>
      )}
      
      {showDropdown && !disabled && filteredUsers.length > 0 && (
        <div className="absolute z-10 mt-1 w-full bg-white shadow-lg rounded-md border border-slate-200 max-h-60 overflow-auto">
          {filteredUsers.slice(0, 10).map((user) => (
            <div
              key={user.id}
              className="px-4 py-3 hover:bg-slate-50 cursor-pointer flex items-center gap-3 border-b border-slate-100 last:border-b-0"
              onMouseDown={() => {
                const userName = `${user.emp_fname || ''} ${user.emp_lname || ''}`.trim();
                setSearchInput(userName);
                onChange(userName);
                // Notify parent component about user selection with ID
                if (onUserSelect) {
                  onUserSelect(user.id, userName);
                }
                setShowDropdown(false);
              }}
            >
              <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center">
                <User className="h-4 w-4 text-slate-500" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-medium text-slate-900 truncate">
                  {`${user.emp_fname || ''} ${user.emp_lname || ''}`.trim()}
                </div>
                <div className="text-sm text-slate-500 truncate">
                  {user.department || 'No department'} • {user.emp_email || user.email}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default function RequestPage() {
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();
  const { data: session } = useSession();
  const [templateData, setTemplateData] = useState<TemplateData | null>(null);
  const [slaData, setSlaData] = useState<SLAData | null>(null);
  const [formData, setFormData] = useState<Record<string, any>>({});
  const [supportGroups, setSupportGroups] = useState<any[]>([]);
  const [technicians, setTechnicians] = useState<any[]>([]);
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [attachments, setAttachments] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null); // Track selected user ID for technicians
  const fileInputRef = useRef<HTMLInputElement>(null);

  const templateId = params?.id as string;
  const requestType = searchParams?.get('type') || 'service'; // 'service' or 'incident'
  const incidentId = searchParams?.get('incidentId');

  useEffect(() => {
    if (templateId) {
      fetchTemplateData();
      fetchSupportGroups();
      fetchTechnicians();
      fetchAllUsers();
    }
  }, [templateId, session]);

  // Helper function to check if current user is a technician
  const isCurrentUserTechnician = () => {
    console.log('🔍 Checking if user is technician...');
    console.log('  - Session isTechnician flag:', session?.user?.isTechnician);
    console.log('  - Session user ID:', session?.user?.id);
    console.log('  - Session user name:', session?.user?.name);
    console.log('  - Technicians count:', technicians.length);
    
    // First check session flag
    if (session?.user?.isTechnician) {
      console.log('✅ User is technician via session flag');
      return true;
    }
    
    // If no session flag, check if user exists in technicians table by user ID
    if (session?.user?.id && technicians.length > 0) {
      const sessionUserId = parseInt(session.user.id);
      console.log('  - Parsed session user ID:', sessionUserId);
      
      // Log all technician records for debugging
      console.log('  - Available technicians:', technicians.map(tech => ({
        id: tech.id,
        userId: tech.userId,
        displayName: tech.displayName,
        isActive: tech.isActive
      })));
      
      const foundTechnician = technicians.find((tech: any) => 
        tech.userId === sessionUserId && tech.isActive
      );
      console.log('  - Found technician record:', foundTechnician);
      
      if (foundTechnician) {
        console.log('✅ User is technician via database lookup');
        return true;
      }
    }
    
    console.log('❌ User is not a technician');
    return false;
  };

  // Get current user technician record
  const getCurrentUserTechnician = () => {
    if (session?.user?.id && technicians.length > 0) {
      const sessionUserId = parseInt(session.user.id);
      return technicians.find((tech: any) => 
        tech.userId === sessionUserId
      );
    }
    return null;
  };

  // Auto-select current user as technician when both templateData and technicians are loaded
  // DISABLED: Auto-selection removed to allow manual technician selection
  /*
  useEffect(() => {
    if (templateData && technicians.length > 0 && session?.user?.id) {
      const currentUserTechnician = getCurrentUserTechnician();
      const userIsTechnician = isCurrentUserTechnician();
      
      console.log('🔧 Auto-select useEffect triggered:');
      console.log('  - Session user ID:', session?.user?.id);
      console.log('  - Technicians loaded:', technicians.length);
      console.log('  - Current user technician record:', currentUserTechnician);
      console.log('  - User is technician:', userIsTechnician);
      
      if (currentUserTechnician || userIsTechnician) {
        // Find technician fields and auto-populate with current user
        const technicianFields = templateData.fields?.filter((field: FormField) => field.type === 'technician') || [];
        if (technicianFields.length > 0) {
          setFormData(prev => {
            const updated = { ...prev };
            let hasUpdates = false;
            technicianFields.forEach(field => {
              // For technicians: always set current user, for non-technicians: set if no value exists
              if (userIsTechnician || !updated[field.id]) {
                if (currentUserTechnician) {
                  updated[field.id] = currentUserTechnician.id;
                  hasUpdates = true;
                } else if (!userIsTechnician) {
                  // For non-technicians, just use their name from session
                  const userName = session?.user?.name;
                  if (userName) {
                    updated[field.id] = userName;
                    hasUpdates = true;
                  }
                }
              }
            });
            return hasUpdates ? updated : prev;
          });
        }
      }
    }
  }, [templateData, technicians, session?.user?.id]);
  */

  // Auto-populate name fields when session becomes available
  useEffect(() => {
    if (templateData && session?.user?.name) {
      const nameFields = templateData.fields?.filter((field: FormField) => 
        field.type === 'text' && (field.label.toLowerCase().includes('name') || field.id.toLowerCase().includes('name'))
      ) || [];
      
      if (nameFields.length > 0) {
        setFormData(prev => {
          const updated = { ...prev };
          let hasUpdates = false;
          
          nameFields.forEach(field => {
            // Always set current user's name, even if field already has a value
            updated[field.id] = session.user.name;
            hasUpdates = true;
          });
          
          return hasUpdates ? updated : prev;
        });
      }
    }
  }, [templateData, session?.user?.name]);

  // Auto-populate first level approvers when template and users are both loaded
  useEffect(() => {
    if (templateData && allUsers.length > 0) {
      // Small delay to ensure form data is properly initialized
      const timer = setTimeout(() => {
        autoPopulateFirstLevelApprovers(templateData);
      }, 100);
      
      return () => clearTimeout(timer);
    }
  }, [templateData, allUsers]);

  const fetchTemplateData = async () => {
    try {
      const response = await fetch(`/api/templates/${templateId}`);
      if (response.ok) {
        const template = await response.json();
        
        // Debug: Log the complete template structure
        console.log('🔍 TEMPLATE DEBUG - Complete template data:', template);
        console.log('🔍 TEMPLATE DEBUG - Template keys:', Object.keys(template));
        console.log('🔍 TEMPLATE DEBUG - ApprovalWorkflow exists?', !!template.approvalWorkflow);
        console.log('🔍 TEMPLATE DEBUG - ApprovalWorkflow data:', template.approvalWorkflow);
        
        // Parse fields if they come as a JSON string
        if (template.fields && typeof template.fields === 'string') {
          try {
            template.fields = JSON.parse(template.fields);
          } catch (parseError) {
            console.error('Error parsing template fields:', parseError);
            template.fields = [];
          }
        }
        
        // Parse approvalWorkflow if it comes as a JSON string
        if (template.approvalWorkflow && typeof template.approvalWorkflow === 'string') {
          try {
            template.approvalWorkflow = JSON.parse(template.approvalWorkflow);
            console.log('🔧 TEMPLATE DEBUG - Parsed approvalWorkflow from JSON:', template.approvalWorkflow);
          } catch (parseError) {
            console.error('Error parsing template approvalWorkflow:', parseError);
            template.approvalWorkflow = null;
          }
        }
        
        setTemplateData(template);
        
        // Set SLA data from template
        if (template.slaService) {
          setSlaData({
            id: template.slaService.id,
            name: template.slaService.name,
            description: template.slaService.description || '',
            resolutionDays: template.slaService.resolutionDays || 0,
            resolutionHours: template.slaService.resolutionHours || 0,
            resolutionMinutes: template.slaService.resolutionMinutes || 0,
            responseTime: template.slaService.responseTime,
            timeUnit: 'hours'
          });
        }
        
        // Initialize form data with default values and current user info
        const initialFormData: Record<string, any> = {};
        if (Array.isArray(template.fields)) {
          template.fields.forEach((field: FormField) => {
            if (field.defaultValue) {
              // Handle different field types for default values
              switch (field.type) {
                case 'priority':
                  initialFormData[field.id] = field.defaultValue;
                  break;
                case 'status':
                  initialFormData[field.id] = typeof field.defaultValue === 'string'
                    ? field.defaultValue.toLowerCase().replace(/\s+/g, '_')
                    : Array.isArray(field.defaultValue)
                      ? field.defaultValue.map(v => typeof v === 'string' ? v.toLowerCase().replace(/\s+/g, '_') : v)
                      : field.defaultValue;
                  break;
                case 'select':
                  initialFormData[field.id] = typeof field.defaultValue === 'string'
                    ? field.defaultValue.toLowerCase().replace(/\s+/g, '_')
                    : Array.isArray(field.defaultValue)
                      ? field.defaultValue.map(v => typeof v === 'string' ? v.toLowerCase().replace(/\s+/g, '_') : v)
                      : field.defaultValue;
                  break;
                case 'multiselect':
                  initialFormData[field.id] = Array.isArray(field.defaultValue) ? field.defaultValue : [field.defaultValue];
                  break;
                default:
                  initialFormData[field.id] = field.defaultValue;
              }
            } else if (field.type === 'priority' && field.options && field.options.length > 0) {
              // Set default priority to the first option if no default value is specified
              initialFormData[field.id] = field.options[0];
            }
            
            // Auto-populate name field with current user's name
            if (field.type === 'text' && (field.label.toLowerCase().includes('name') || field.id.toLowerCase().includes('name')) && session?.user) {
              const userName = session.user.name || '';
              if (userName) {
                // Always set the current user's name, overriding any default value
                initialFormData[field.id] = userName;
              }
            }
          });
          
          // Incident-specific logic: Set status to 'open' and fetch SLA based on priority
          if (requestType === 'incident') {
            // Find status field and set it to 'open'
            const statusField = template.fields.find((field: FormField) => field.type === 'status');
            if (statusField) {
              initialFormData[statusField.id] = 'open';
            }
            
            // Fetch SLA based on priority from sla_incident table
            const priorityField = template.fields.find((field: FormField) => field.type === 'priority');
            if (priorityField && initialFormData[priorityField.id]) {
              const priority = initialFormData[priorityField.id];
              fetchIncidentSLA(priority);
            }
          }
        }
        setFormData(initialFormData);

        // Auto-populate first level approvers after form data is initialized
        await autoPopulateFirstLevelApprovers(template);
      }
    } catch (error) {
      console.error('Error fetching template:', error);
      toast({
        title: "Error",
        description: "Failed to load template data",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  // Fetch incident SLA based on priority from sla_incident table
  const fetchIncidentSLA = async (priority: string) => {
    try {
      const response = await fetch(`/api/sla-incident/by-priority?priority=${encodeURIComponent(priority)}`);
      if (response.ok) {
        const data = await response.json();
        if (data.success && data.data) {
          const incidentSla = {
            id: data.data.id,
            name: data.data.name,
            description: data.data.description,
            resolutionDays: data.data.resolutionDays,
            resolutionHours: data.data.resolutionHours,
            resolutionMinutes: data.data.resolutionMinutes,
            responseTime: data.data.responseHours * 60 + data.data.responseMinutes, // Convert to minutes
            timeUnit: 'minutes'
          };
          setSlaData(incidentSla);
        }
      }
    } catch (error) {
      console.error('Error fetching incident SLA:', error);
    }
  };

  // Auto-populate first level approvers based on template approval workflow
  const autoPopulateFirstLevelApprovers = async (template: any) => {
    console.log('🔄 Starting auto-population of first level approvers...');
    console.log('  - Template:', template?.name);
    console.log('  - Current user:', session?.user);
    
    // Check for approvalWorkflow in different possible field names
    let approvalWorkflow = template?.approvalWorkflow || 
                          template?.approval_workflow || 
                          template?.approvalConfig ||
                          template?.approval_config;
    
    console.log('🔍 APPROVAL DEBUG - Raw approvalWorkflow:', approvalWorkflow);
    console.log('🔍 APPROVAL DEBUG - Type:', typeof approvalWorkflow);
    
    // Try to parse if it's a string
    if (typeof approvalWorkflow === 'string') {
      try {
        approvalWorkflow = JSON.parse(approvalWorkflow);
        console.log('🔧 APPROVAL DEBUG - Parsed from JSON:', approvalWorkflow);
      } catch (error) {
        console.error('❌ APPROVAL DEBUG - Failed to parse JSON:', error);
        approvalWorkflow = null;
      }
    }
    
    if (!approvalWorkflow || !session?.user?.id) {
      console.log('❌ No approval workflow or user session');
      console.log('  - approvalWorkflow exists:', !!approvalWorkflow);
      console.log('  - session.user.id exists:', !!session?.user?.id);
      return;
    }

    try {
      const approvalConfig = approvalWorkflow;
      console.log('📋 Approval config:', approvalConfig);

      // Get Level 1 approvers (order: 1 or the lowest order)
      let level1Approvers: any[] = [];
      
      if (approvalConfig.levels && Array.isArray(approvalConfig.levels)) {
        // Find level with order: 1 or the lowest order
        const sortedLevels = approvalConfig.levels.sort((a: any, b: any) => a.order - b.order);
        const firstLevel = sortedLevels[0];
        console.log('📌 First level data:', firstLevel);
        level1Approvers = firstLevel?.approvers || [];
      }

      console.log('📋 Level 1 approvers from template:', level1Approvers);

      if (level1Approvers.length === 0) {
        console.log('ℹ️ No Level 1 approvers found in template');
        return;
      }

      const resolvedApproverIds: string[] = [];
      const currentUserId = parseInt(session.user.id);

      for (const approver of level1Approvers) {
        console.log('🔍 Processing approver:', approver);
        console.log('🔍 Approver ID:', approver.id, 'Type:', typeof approver.id);

        if (approver.id === -1) {
          console.log('👤 Processing reporting_to approver (ID: -1)...');
          console.log('🔍 Current user ID:', currentUserId);
          console.log('🔍 All users count:', allUsers.length);
          
          // Get the requester's reporting_to from users table
          const currentUser = allUsers.find(user => user.id === currentUserId);
          console.log('🔍 Found current user:', currentUser);
          
          if (currentUser?.reporting_to) {
            console.log('✅ Found reporting_to:', currentUser.reporting_to);
            resolvedApproverIds.push(String(currentUser.reporting_to));
          } else if (currentUser?.reportingToId) {
            console.log('✅ Found reportingToId:', currentUser.reportingToId);
            resolvedApproverIds.push(String(currentUser.reportingToId));
          } else {
            console.log('❌ No reporting_to or reportingToId found for current user');
            console.log('🔍 User properties:', Object.keys(currentUser || {}));
          }

        } else if (approver.id === -2) {
          console.log('🏢 Processing department_head approver (ID: -2)...');
          console.log('🔍 Current user ID:', currentUserId);
          
          // Get the requester's department then get the departmentHeadId
          const currentUser = allUsers.find(user => user.id === currentUserId);
          console.log('🔍 Found current user:', currentUser);
          
          if (currentUser?.departmentId) {
            console.log('🔍 Fetching department details for departmentId:', currentUser.departmentId);
            
            try {
              const deptResponse = await fetch(`/api/departments/${currentUser.departmentId}`);
              console.log('🔍 Department API response status:', deptResponse.status);
              
              if (deptResponse.ok) {
                const department = await deptResponse.json();
                console.log('🏢 Department details:', department);
                
                if (department.departmentHeadId) {
                  console.log('✅ Found departmentHeadId:', department.departmentHeadId);
                  resolvedApproverIds.push(String(department.departmentHeadId));
                } else {
                  console.log('❌ No departmentHeadId found in department');
                }
              } else {
                const errorText = await deptResponse.text();
                console.log('❌ Failed to fetch department details:', errorText);
              }
            } catch (error) {
              console.log('❌ Error fetching department:', error);
            }
          } else {
            console.log('❌ No departmentId found for current user');
            console.log('🔍 User properties:', Object.keys(currentUser || {}));
          }

        } else if (typeof approver.id === 'number' && approver.id > 0) {
          // Direct user ID
          console.log('🆔 Processing direct user ID approver:', approver.id);
          resolvedApproverIds.push(String(approver.id));
        }
      }

      console.log('🎯 Final resolved approver IDs:', resolvedApproverIds);

      // Remove duplicates
      const uniqueApproverIds = Array.from(new Set(resolvedApproverIds));

      // Find the "Select Approvers" field and auto-populate it
      const approverField = template.fields?.find((field: any) => 
        field.id === '12' || 
        (field.type === 'input-list' && field.label.toLowerCase().includes('approver'))
      );

      if (approverField && uniqueApproverIds.length > 0) {
        console.log('📝 Auto-populating approver field:', approverField.id);
        
        setFormData(prev => {
          const currentValue = prev[approverField.id];
          const currentApprovers = Array.isArray(currentValue) ? currentValue : 
                                 (currentValue ? [currentValue] : []);
          
          // Merge template approvers with existing approvers (remove duplicates)
          const mergedApprovers = Array.from(new Set([...currentApprovers, ...uniqueApproverIds]));
          
          console.log('🔄 Merging approvers:', {
            existing: currentApprovers,
            template: uniqueApproverIds,
            merged: mergedApprovers
          });
          
          return {
            ...prev,
            [approverField.id]: mergedApprovers
          };
        });
      } else {
        console.log('❌ No approver field found or no resolved approvers');
      }

    } catch (error) {
      console.error('❌ Error in auto-populate approvers:', error);
    }
  };

  const fetchSupportGroups = async () => {
    try {
      const response = await fetch('/api/support-groups?limit=100');
      if (response.ok) {
        const data = await response.json();
        setSupportGroups(data.supportGroups || []);
      }
    } catch (error) {
      console.error('Error fetching support groups:', error);
    }
  };

  const fetchTechnicians = async () => {
    try {
      const response = await fetch('/api/technicians?limit=100');
      if (response.ok) {
        const data = await response.json();
        const activeTechnicians = data.technicians?.filter((tech: any) => tech.isActive) || [];
        console.log('Fetched technicians:', activeTechnicians); // Debug log
        setTechnicians(activeTechnicians);
      }
    } catch (error) {
      console.error('Error fetching technicians:', error);
    }
  };

  const fetchAllUsers = async () => {
    try {
      // Fetch ALL users for email notifications (not just approvers)
      const response = await fetch('/api/users');
      if (response.ok) {
        const data = await response.json();
        const users = data.users || data || [];
        setAllUsers(users);
      }
    } catch (error) {
      console.error('Error fetching users:', error);
    }
  };

  // Manual trigger function for debugging or manual population
  const manualPopulateApprovers = async () => {
    if (templateData) {
      console.log('🔄 Manually triggering approver population...');
      await autoPopulateFirstLevelApprovers(templateData);
    } else {
      console.log('❌ No template data available for manual population');
    }
  };

  // Note: Email handling is now managed by the enhanced EmailTagInput component

  // File upload handlers
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    console.log('Drag over');
    setDragActive(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    console.log('Drag leave');
    setDragActive(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    console.log('Files dropped');
    setDragActive(false);
    const files = Array.from(e.dataTransfer.files);
    handleFiles(files);
  }, []);

  const handleFiles = (files: File[]) => {
    console.log('Files received:', files);
    
    const validFiles = files.filter(file => {
      if (file.size > 10 * 1024 * 1024) { // 10MB limit
        toast({
          title: "File too large",
          description: `File ${file.name} is too large. Maximum size is 10MB.`,
          variant: "destructive"
        });
        return false;
      }
      return true;
    });

    console.log('Valid files:', validFiles);
    
    setUploadedFiles(prev => {
      const newFiles = [...prev, ...validFiles];
      console.log('Updated uploadedFiles:', newFiles);
      return newFiles;
    });
    setAttachments(prev => [...prev, ...validFiles]);
  };

  const removeFile = useCallback((index: number) => {
    setUploadedFiles(prev => prev.filter((_, i) => i !== index));
    setAttachments(prev => prev.filter((_, i) => i !== index));
  }, []);

  const handleFieldChange = (fieldId: string, value: any) => {
    console.log(`Field ${fieldId} changed to:`, value, typeof value);
    
    // Special debug logging for email-related fields
    if (fieldId === '10' || fieldId.includes('email') || (typeof value === 'object' && Array.isArray(value) && value.length > 0 && typeof value[0] === 'string' && value[0].includes('@'))) {
      console.log('🔍 EMAIL FIELD DEBUG:', {
        fieldId,
        value,
        type: typeof value,
        isArray: Array.isArray(value),
        arrayLength: Array.isArray(value) ? value.length : 'N/A',
        currentFormData: formData
      });
    }
    
    setFormData(prev => ({
      ...prev,
      [fieldId]: value
    }));

    // For incident requests, update SLA when priority changes
    if (requestType === 'incident' && templateData?.fields) {
      const priorityField = templateData.fields.find((field: FormField) => field.type === 'priority');
      if (priorityField && fieldId === priorityField.id && value) {
        fetchIncidentSLA(value);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);

    try {
      // Validate required fields
      const templateFields = Array.isArray(templateData?.fields) ? templateData?.fields : [];
      const requiredFields = templateFields?.filter(field => field.required && !field.technicianOnly);
      
      const missingFields = requiredFields?.filter(field => {
        const value = formData[field.id];
        
        // Check for null or undefined
        if (value === null || value === undefined) return true;
        
        // For arrays (like email lists, approvers)
        if (Array.isArray(value) && value.length === 0) return true;
        
        // For strings and rich text fields
        if (typeof value === 'string') {
          // Trim whitespace
          const trimmedValue = value.trim();
          
          // If empty after trimming
          if (trimmedValue === '') return true;
          
          // For rich text fields (like Description), check if content is effectively empty
          if (field.type === 'richtext' || field.label.toLowerCase().includes('description')) {
            // Remove HTML tags and check if actual text content is empty
            const textContent = trimmedValue
              .replace(/<[^>]*>/g, '') // Remove HTML tags
              .replace(/&nbsp;/g, ' ') // Replace non-breaking spaces
              .replace(/\s+/g, ' ') // Normalize whitespace
              .trim();
            
            if (textContent === '') return true;
          }
        }
        
        return false;
      });
      
      if (missingFields && missingFields.length > 0) {
        setSubmitting(false); // Stop loading state
        toast({
          title: "Missing Required Fields",
          description: `Please fill in: ${missingFields.map(f => f.label).join(', ')}`,
          variant: "destructive"
        });
        return;
      }

      // First, upload files if any
      let uploadedFileData: any[] = [];
      if (uploadedFiles.length > 0) {
        const fileFormData = new FormData();
        uploadedFiles.forEach(file => {
          fileFormData.append('files', file);
        });
        
        const fileUploadResponse = await fetch('/api/attachments', {
          method: 'POST',
          body: fileFormData
        });

        if (fileUploadResponse.ok) {
          const fileResult = await fileUploadResponse.json();
          uploadedFileData = fileResult.files || [];
          console.log('Files uploaded successfully to database:', uploadedFileData);
        } else {
          throw new Error('Failed to upload files to database');
        }
      }

      // Prepare the request data
      const requestData = {
        templateId: templateData?.id,
        templateName: templateData?.name,
        type: templateData?.type,
        formData,
        attachments: uploadedFileData.map(f => f.originalName), // Use original file names for linking
        selectedUserId: selectedUserId, // Include selected user ID for technician submissions
      };

      console.log('Submitting request:', requestData);
      console.log('Selected user ID:', selectedUserId);
      
      // Submit to the API endpoint
      const response = await fetch('/api/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestData)
      });

      if (!response.ok) {
        const error = await response.json();
        console.error('Server error response:', error);
        throw new Error(error.error || error.details || 'Failed to submit request');
      }

      const result = await response.json();
      console.log('Request submitted successfully:', result);

      // Send CC notification emails if field 10 (email_to_notify) has values
      if (result.request?.id && formData['10']) {
        try {
          const emailNotifyField = formData['10'];
          console.log('Email notify field value:', emailNotifyField);
          
          // Handle both string and array formats
          let emailList = [];
          if (typeof emailNotifyField === 'string') {
            emailList = emailNotifyField.split(',').map(email => email.trim()).filter(email => email);
          } else if (Array.isArray(emailNotifyField)) {
            emailList = emailNotifyField;
          }
          
          if (emailList.length > 0) {
            console.log('Sending CC notification emails to:', emailList);
            
            const emailData = {
              requestId: result.request.id,
              templateKey: 'acknowledge-cc-new-request'
            };

            const emailResponse = await fetch('/api/notifications/send-email', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(emailData)
            });

            if (emailResponse.ok) {
              const emailResult = await emailResponse.json();
              console.log('CC notification emails sent successfully:', emailResult);
            } else {
              const emailError = await emailResponse.json();
              console.error('Failed to send CC notification emails:', emailError);
              // Don't fail the whole request submission for email issues
            }
          }
        } catch (emailError) {
          console.error('Error sending CC notification emails:', emailError);
          // Don't fail the whole request submission for email issues
        }
      }

      // Send approver notification email (send to current level approver)
      if (result.request?.id && (templateData as any)?.requiresApproval) {
        try {
          console.log('Sending approver notification email...');
          
          const approverEmailData = {
            requestId: result.request.id,
            templateKey: 'notify-approver-approval'
          };

          const approverEmailResponse = await fetch('/api/notifications/send-email', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(approverEmailData)
          });

          if (approverEmailResponse.ok) {
            const approverEmailResult = await approverEmailResponse.json();
            console.log('Approver notification email sent successfully:', approverEmailResult);
          } else {
            const approverEmailError = await approverEmailResponse.json();
            console.error('Failed to send approver notification email:', approverEmailError);
            // Don't fail the whole request submission for email issues
          }
        } catch (emailError) {
          console.error('Error sending approver notification email:', emailError);
          // Don't fail the whole request submission for email issues
        }
      }

      // Redirect first, then stop loading state
      router.push('/requests/view');
      
      // Stop loading state after redirect
      setTimeout(() => {
        setSubmitting(false);
      }, 50);
      
      // Show success toast after redirect
      setTimeout(() => {
        toast({
          title: "Request Submitted Successfully",
          description: `Your ${requestType} request has been submitted with ID: ${result.request?.id || 'N/A'}`,
        });
      }, 100);
      
    } catch (error) {
      console.error('Error submitting request:', error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to submit request';
      toast({
        title: "Error",
        description: errorMessage,
        variant: "destructive"
      });
      setSubmitting(false);
    }
  };

  const convertValueToDisplayText = (value: string, options: string[] = []) => {
    if (!value || !options) return value;
    
    // Find the option that when normalized matches the value
    const matchingOption = options.find(option => 
      option.toLowerCase().replace(/\s+/g, '_') === value
    );
    
    return matchingOption || value;
  };

  const renderField = (field: FormField) => {
    const value = formData[field.id] || '';
    const userIsTechnician = isCurrentUserTechnician();
    
    // Override disabled/readonly for technician fields if user is a technician
    let isDisabled = field.disabled || field.readonly || (field.technicianOnly && !userIsTechnician);
    
    // Special handling for name fields when user is a technician
    if (field.type === 'text' && 
        (field.label.toLowerCase().includes('name') || field.id.toLowerCase().includes('name')) && 
        userIsTechnician) {
      // For technicians, override readonly/disabled on name fields to allow editing
      isDisabled = false;
      console.log('Overriding readonly/disabled for technician name field:', field.label);
    }
    
    // Special handling for technician fields
    if (field.type === 'technician') {
      if (userIsTechnician) {
        // If user is technician, override any readonly/disabled settings
        isDisabled = false;
      } else {
        // If user is not technician, make it readonly
        isDisabled = true;
      }
    }
    
    const isRequired = field.required && !isDisabled;

    // Always use ApproverTagSelect for Select Approvers if type is 'input-list' and label matches
   if (field.type === 'input-list' && field.label.toLowerCase().includes('approver')) {
  // Value should be an array of approver IDs
  const approverIds = Array.isArray(value) ? value : [];
  return (
    <ApproverTagSelect
      selectedApproverIds={approverIds}
      onChange={(ids) => handleFieldChange(field.id, ids)}
      users={allUsers}
      disabled={isDisabled}
      placeholder="Search by name, email, or department"
    />
  );
}

    // ...existing code...
    switch (field.type) {
      case 'text':
      case 'email':
      case 'url':
        // Special handling for name fields when user is a technician - show as editable Select
        if (field.type === 'text' && 
            (field.label.toLowerCase().includes('name') || field.id.toLowerCase().includes('name')) && 
            userIsTechnician) {
          console.log('=== TECHNICIAN NAME FIELD DEBUG ===');
          console.log('Field info:', { 
            id: field.id, 
            type: field.type, 
            label: field.label,
            readonly: field.readonly,
            disabled: field.disabled,
            originalIsDisabled: isDisabled
          });
          console.log('User session:', session?.user);
          console.log('Technicians:', technicians);
          console.log('Is technician?', userIsTechnician);
          console.log('===============================');
          return (
            <EditableNameSelect
              value={value}
              onChange={(val) => handleFieldChange(field.id, val)}
              onUserSelect={(userId, userName) => {
                // Store both the display name and user ID
                handleFieldChange(field.id, userName);
                setSelectedUserId(userId);
                console.log('Technician selected user:', { userId, userName });
              }}
              users={allUsers}
              disabled={false} // Always allow editing for technicians
              required={isRequired}
              placeholder="Type name or select from dropdown"
            />
          );
        }
        
        return (
          <Input
            placeholder={field.placeholder}
            value={value}
            onChange={(e) => handleFieldChange(field.id, e.target.value)}
            disabled={isDisabled}
            required={isRequired}
            type={field.type}
            className={`w-full bg-white/70 border-slate-200 focus:border-slate-400 ${isDisabled ? 'opacity-60 cursor-not-allowed bg-gray-100' : ''}`}
          />
        );

      case 'phone':
        return (
          <Input
            placeholder={field.placeholder || 'Enter phone number'}
            value={value}
            onChange={(e) => handleFieldChange(field.id, e.target.value)}
            disabled={isDisabled}
            required={isRequired}
            type="tel"
            className={`w-full bg-white/70 border-slate-200 focus:border-slate-400 ${isDisabled ? 'opacity-60 cursor-not-allowed bg-gray-100' : ''}`}
          />
        );

      case 'textarea':
      case 'richtext':
        if (field.type === 'richtext') {
          return (
            <RichTextEditor
              value={value}
              onChange={(val) => handleFieldChange(field.id, val)}
              placeholder={field.placeholder}
              disabled={isDisabled}
              className="bg-white/70 border-slate-200"
            />
          );
        }
        return (
          <Textarea
            placeholder={field.placeholder}
            value={value}
            onChange={(e) => handleFieldChange(field.id, e.target.value)}
            disabled={isDisabled}
            required={isRequired}
            rows={4}
            className={`w-full bg-white/70 border-slate-200 focus:border-slate-400 ${isDisabled ? 'opacity-60 cursor-not-allowed bg-gray-100' : ''}`}
          />
        );

      case 'select':
        return (
          <Select 
            value={value} 
            onValueChange={(val) => handleFieldChange(field.id, val)} 
            disabled={isDisabled}
            required={isRequired}
          >
            <SelectTrigger className={`bg-white/70 border-slate-200 focus:border-slate-400 ${isDisabled ? 'opacity-60 cursor-not-allowed bg-gray-100' : ''}`}>
              <SelectValue placeholder={`${field.label.charAt(0).toUpperCase() + field.label.slice(1)}`}>
                {value && convertValueToDisplayText(value, field.options)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {field.options?.map((option: string) => {
                const normalizedValue = option.toLowerCase().replace(/\s+/g, '_');
                return (
                  <SelectItem key={option} value={normalizedValue}>
                    {option}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        );

      case 'priority':
        return (
          <Select 
            value={value} 
            onValueChange={(val) => handleFieldChange(field.id, val)} 
            disabled={isDisabled}
            required={isRequired}
          >
            <SelectTrigger className={`bg-white/70 border-slate-200 focus:border-slate-400 ${isDisabled ? 'opacity-60 cursor-not-allowed bg-gray-100' : ''}`}>
              <SelectValue placeholder="Select priority" />
            </SelectTrigger>
            <SelectContent>
              {field.options?.map((option: string) => (
                <SelectItem key={option} value={option}>
                  <div className="flex items-center gap-2">
                    <Badge className={getPriorityColor(option)} variant="outline">
                      {option}
                    </Badge>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );

      case 'status':
        console.log('🔍 Status field debug:', {
          fieldId: field.id,
          currentValue: value,
          options: field.options,
          formData: formData
        });
        return (
          <Select 
            value={value} 
            onValueChange={(val) => {
              console.log('🔄 Status changed:', { from: value, to: val });
              handleFieldChange(field.id, val);
            }} 
            disabled={isDisabled}
            required={isRequired}
          >
            <SelectTrigger className={`bg-white/70 border-slate-200 focus:border-slate-400 ${isDisabled ? 'opacity-60 cursor-not-allowed bg-gray-100' : ''}`}>
              <SelectValue placeholder="Select status">
                {value && (
                  <div className="flex items-center gap-2">
                    <Badge className={getStatusColor(convertValueToDisplayText(value, field.options))} variant="outline">
                      {convertValueToDisplayText(value, field.options)}
                    </Badge>
                  </div>
                )}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {field.options?.map((option: string) => {
                const normalizedValue = option.toLowerCase().replace(/\s+/g, '_');
                console.log('📋 Status option:', { original: option, normalized: normalizedValue });
                return (
                  <SelectItem key={option} value={normalizedValue}>
                    <div className="flex items-center gap-2">
                      <Badge className={getStatusColor(option)} variant="outline">
                        {option}
                      </Badge>
                    </div>
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        );

      case 'mode':
        return (
          <Select 
            value={value} 
            onValueChange={(val) => handleFieldChange(field.id, val)} 
            disabled={isDisabled}
            required={isRequired}
          >
            <SelectTrigger className={`bg-white/70 border-slate-200 focus:border-slate-400 ${isDisabled ? 'opacity-60 cursor-not-allowed bg-gray-100' : ''}`}>
              <SelectValue placeholder="Select mode" />
            </SelectTrigger>
            <SelectContent>
              {field.options?.map((option: string) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );

      case 'request_type':
        return (
          <Select 
            value={value} 
            onValueChange={(val) => handleFieldChange(field.id, val)} 
            disabled={isDisabled}
            required={isRequired}
          >
            <SelectTrigger className={`bg-white/70 border-slate-200 focus:border-slate-400 ${isDisabled ? 'opacity-60 cursor-not-allowed bg-gray-100' : ''}`}>
              <SelectValue placeholder="Select request type" />
            </SelectTrigger>
            <SelectContent>
              {field.options?.map((option: string) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );

      case 'group':
        return (
          <Select 
            value={value} 
            onValueChange={(val) => handleFieldChange(field.id, val)} 
            disabled={isDisabled}
            required={isRequired}
          >
            <SelectTrigger className={`bg-white/70 border-slate-200 focus:border-slate-400 ${isDisabled ? 'opacity-60 cursor-not-allowed bg-gray-100' : ''}`}>
              <SelectValue placeholder="Select support group" />
            </SelectTrigger>
            <SelectContent>
              {supportGroups.map((group) => (
                <SelectItem key={group.id} value={group.id}>
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4" />
                    <div>
                      <div className="font-medium">{group.name}</div>
                      <div className="text-sm text-gray-500">{group.description}</div>
                    </div>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );

      case 'technician':
        console.log('Rendering technician field, available technicians:', technicians); // Debug log
        return (
          <Select 
            value={value || ""} 
            onValueChange={(val) => handleFieldChange(field.id, val === "none" ? "" : val)} 
            disabled={isDisabled}
            required={isRequired}
          >
            <SelectTrigger className={`bg-white/70 border-slate-200 focus:border-slate-400 ${isDisabled ? 'opacity-60 cursor-not-allowed bg-gray-100' : ''}`}>
              <SelectValue placeholder="Select technician or leave for automatic assignment" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">
                <div className="flex items-center gap-2">
                  <User className="h-4 w-4" />
                  <div>
                    <div className="font-medium">None (Automatic Assignment)</div>
                    <div className="text-sm text-gray-500">System will auto-assign a technician</div>
                  </div>
                </div>
              </SelectItem>
              {technicians.map((tech) => {
                console.log('Rendering technician option:', tech); // Debug log
                return (
                  <SelectItem key={tech.id} value={tech.id}>
                    <div className="flex items-center gap-2 py-1">
                      <User className="h-4 w-4 shrink-0 text-gray-600" />
                      <div className="flex flex-col">
                        <span className="font-medium leading-tight">
                          {tech.displayName || `${tech.user?.emp_fname || ''} ${tech.user?.emp_lname || ''}`.trim() || 'Unknown'} 
                          {tech.employeeId || tech.user?.emp_code ? ` • ${tech.employeeId || tech.user?.emp_code}` : ''} 
                          {tech.department?.name || tech.user?.department ? ` • ${tech.department?.name || tech.user?.department}` : ''}
                        </span>
                      </div>
                    </div>
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        );

      case 'email-list':
      case 'emails':
        const currentEmails = Array.isArray(value) ? value : (value ? [value] : []);
        return (
          <EmailTagInput
            emails={currentEmails}
            onChange={(emails) => handleFieldChange(field.id, emails)}
            users={allUsers}
            placeholder="Enter email address or search users..."
            disabled={isDisabled}
          />
        );

    case 'approvers':
    case 'approver-list': {
      // Value should be an array of approver IDs
      const approverIds = Array.isArray(value) ? value : [];
      return (
        <ApproverTagSelect
          selectedApproverIds={approverIds}
          onChange={(ids) => handleFieldChange(field.id, ids)}
          users={allUsers}
          disabled={isDisabled}
          placeholder="Search by name, email, or department"
        />
      );
    }

      case 'category':
        return (
          <Input
            value={value || field.defaultValue || 'No category selected'}
            placeholder="No category selected"
            disabled={true}
            readOnly={true}
            className="w-full bg-blue-50 border-blue-200 text-blue-700"
          />
        );

      case 'multiselect':
        return (
          <div className={`space-y-2 ${isDisabled ? 'opacity-60' : ''}`}>
            {field.options?.map((option, index) => (
              <div key={index} className="flex items-center space-x-2">
                <Checkbox 
                  id={`${field.id}-${index}`}
                  checked={Array.isArray(value) && value.includes(option)}
                  onCheckedChange={(checked) => {
                    const currentValues = Array.isArray(value) ? value : [];
                    if (checked) {
                      handleFieldChange(field.id, [...currentValues, option]);
                    } else {
                      handleFieldChange(field.id, currentValues.filter((v: string) => v !== option));
                    }
                  }}
                  disabled={isDisabled}
                />
                <Label htmlFor={`${field.id}-${index}`} className={isDisabled ? 'opacity-60' : ''}>
                  {option}
                </Label>
              </div>
            ))}
          </div>
        );

      case 'date':
        return (
          <Input
            type="date"
            value={value}
            onChange={(e) => handleFieldChange(field.id, e.target.value)}
            disabled={isDisabled}
            required={isRequired}
            className={`w-full bg-white/70 border-slate-200 focus:border-slate-400 ${isDisabled ? 'opacity-60 cursor-not-allowed bg-gray-100' : ''}`}
          />
        );

      case 'time':
        return (
          <Input
            type="time"
            value={value}
            onChange={(e) => handleFieldChange(field.id, e.target.value)}
            disabled={isDisabled}
            required={isRequired}
            className={`w-full bg-white/70 border-slate-200 focus:border-slate-400 ${isDisabled ? 'opacity-60 cursor-not-allowed bg-gray-100' : ''}`}
          />
        );

      case 'name':
      case 'text':
        // Check if this is a name field (either type 'name' or 'text' with 'name' in label)
        const isNameField = field.type === 'name' || field.label.toLowerCase().includes('name');
        
        console.log('🔧 Rendering text/name field:', {
          fieldId: field.id,
          fieldType: field.type,
          fieldLabel: field.label,
          isNameField,
          isTechnician: isCurrentUserTechnician()
        });
        
        if (isNameField && isCurrentUserTechnician()) {
          return (
            <EditableNameSelect
              value={value}
              onChange={(val) => handleFieldChange(field.id, val)}
              users={allUsers}
              disabled={isDisabled}
              required={isRequired}
              placeholder={field.placeholder || "Enter name or search users"}
            />
          );
        } else {
          return (
            <Input
              placeholder={field.placeholder || (isNameField ? "Enter your name" : "Enter text")}
              value={value}
              onChange={(e) => handleFieldChange(field.id, e.target.value)}
              disabled={isDisabled}
              required={isRequired}
              className={`w-full bg-white/70 border-slate-200 focus:border-slate-400 ${isDisabled ? 'opacity-60 cursor-not-allowed bg-gray-100' : ''}`}
            />
          );
        }

      default:
        return (
          <Input
            placeholder={field.placeholder}
            value={value}
            onChange={(e) => handleFieldChange(field.id, e.target.value)}
            disabled={isDisabled}
            required={isRequired}
            className={`w-full bg-white/70 border-slate-200 focus:border-slate-400 ${isDisabled ? 'opacity-60 cursor-not-allowed bg-gray-100' : ''}`}
          />
        );
    }
  };

  if (loading) {
    return (
      <SessionWrapper>
        <div className="container mx-auto p-6">
          <div className="animate-pulse space-y-6">
            <div className="h-8 bg-gray-200 rounded w-1/3"></div>
            <div className="h-32 bg-gray-200 rounded"></div>
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 bg-gray-200 rounded"></div>
              ))}
            </div>
          </div>
        </div>
      </SessionWrapper>
    );
  }

  if (!templateData) {
    return (
      <SessionWrapper>
        <div className="container mx-auto p-6">
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>
              Template not found or failed to load.
            </AlertDescription>
          </Alert>
        </div>
      </SessionWrapper>
    );
  }

  return (
    <SessionWrapper>
      <style jsx global>{quillStyles}</style>
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-gray-50 to-blue-50">
       
        {/* Header */}
        <header className="bg-white/80 backdrop-blur-xl border-b border-slate-200/60 sticky top-0 z-50">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between h-14 sm:h-16">
              <div className="flex items-center gap-2 sm:gap-4 min-w-0 flex-1">
                <Button variant="ghost" size="sm" onClick={() => router.back()} className="text-slate-600 hover:text-slate-900 hover:bg-slate-100 p-1 sm:p-2">
                  <ArrowLeft className="h-4 w-4 sm:mr-2" />
                  <span className="hidden sm:inline">Back</span>
                </Button>
                <div className="min-w-0 flex-1">
                  <h1 className="text-base sm:text-xl font-bold bg-gradient-to-r from-purple-600 to-blue-600 bg-clip-text text-transparent truncate">
                    {templateData.name}
                  </h1>
                  <p className="text-xs text-slate-500 mt-1 truncate hidden sm:block">{templateData.description}</p>
                </div>
              </div>
            </div>
          </div>
        </header>

        <div className="container mx-auto p-3 sm:p-6 max-w-4xl">
          

          {/* Template Info Alert - Display for Service templates with SLA or Incident templates with priority-based SLA */}
              {(templateData?.slaService || slaData) && (
                <Alert className="mb-6 border-amber-200 bg-amber-50">
                  <AlertCircle className="h-4 w-4 text-amber-600" />
                  <AlertDescription className="flex items-center justify-between text-amber-900">
                    <div>
                      <strong>{templateData.type === 'service' ? 'Service' : 'Incident'} Template:</strong> {templateData.name} |
                      <strong> Category:</strong> {(templateData.category as any)?.name || templateData.category || 'General'} |
                      {templateData.type === 'service' && templateData.slaService && (
                        <>
                          <strong> SLA:</strong> {templateData.slaService.name}
                          (Resolution: {formatDurationFromHours(
                            (templateData.slaService.resolutionDays || 0) * 24 + 
                            (templateData.slaService.resolutionHours || 0) + 
                            (templateData.slaService.resolutionMinutes || 0) / 60
                          )} upon full approvals)
                        </>
                      )}
                      {templateData.type === 'incident' && slaData && (
                        <>
                          <strong> SLA:</strong> {slaData.name}
                          (Resolution: {formatDurationFromHours(
                            (slaData.resolutionDays || 0) * 24 + 
                            (slaData.resolutionHours || 0) + 
                            (slaData.resolutionMinutes || 0) / 60
                          )})
                        </>
                      )}
                      {templateData.selectedTemplate && (
                        <Badge variant="outline" className="ml-2 bg-amber-100 text-amber-700 border-amber-300 status-badge">Requires Approval</Badge>
                      )}
                    
                    </div>
                  </AlertDescription>
                </Alert>
              )}

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Main Form Card */}
            <Card className="bg-white/70 backdrop-blur-sm border-slate-200/60 shadow-lg">
              <CardHeader className="bg-gradient-to-r from-purple-600 to-blue-600 text-white">
                <CardTitle className="flex items-center gap-2">
                  <FileText className="h-5 w-5" />
                  {requestType === 'incident' ? 'Incident Request Details' : 'Service Request Details'}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 sm:space-y-6 p-4 sm:p-6">
                {Array.isArray(templateData.fields) ? templateData.fields
                  .filter((field) => !field.label.toLowerCase().includes('resolution') && field.type !== 'resolution')
                  .map((field) => (
                  <div key={field.id} className="space-y-2">
                    <label className="text-sm font-medium text-slate-700 flex items-center gap-2">
                      {field.type === 'email' && <Mail className="h-4 w-4 text-slate-600" />}
                      {(field.type === 'email-list' || field.type === 'emails') && <Mail className="h-4 w-4 text-slate-600" />}
                      {field.type === 'phone' && <Phone className="h-4 w-4 text-slate-600" />}
                      {field.type === 'date' && <Calendar className="h-4 w-4 text-slate-600" />}
                      {field.type === 'location' && <MapPin className="h-4 w-4 text-slate-600" />}
                      {field.type === 'category' && <Tag className="h-4 w-4 text-slate-600" />}
                      {field.type === 'group' && <Users className="h-4 w-4 text-slate-600" />}
                      {field.type === 'technician' && <User className="h-4 w-4 text-slate-600" />}
                      {(field.type === 'approvers' || field.type === 'approver-list') && <Users className="h-4 w-4 text-slate-600" />}
                      
                      {field.label}
                      {field.required && <span className="text-red-500">*</span>}
                      
                      {field.helpText && (
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Info className="h-4 w-4 text-slate-400 hover:text-slate-600 cursor-help" />
                            </TooltipTrigger>
                            <TooltipContent side="right" className="max-w-md p-3 text-wrap break-words">
                              <p className="text-sm whitespace-pre-wrap">{field.helpText}</p>
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      )}
                    </label>
                    
                    {renderField(field)}
                  </div>
                )) : (
                  <div className="text-center py-8">
                    <p className="text-slate-500">No form fields available for this template.</p>
                  </div>
                )}

                {/* Attachments Section within main form */}
                <div className="pt-6 border-t border-slate-200">
                  <label className="text-sm font-medium text-slate-700 flex items-center gap-2 mb-4">
                    <Paperclip className="h-4 w-4 text-slate-600" />
                    Attachments
                  </label>
                  <div className="space-y-4">
                    <div 
                      className={`border-2 border-dashed rounded-lg p-6 text-center transition-colors cursor-pointer ${
                        dragActive 
                          ? 'border-slate-400 bg-slate-50' 
                          : 'border-slate-300 bg-white/50 hover:border-slate-400 hover:bg-slate-50'
                      }`}
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                      onClick={() => {
                        fileInputRef.current?.click();
                      }}
                    >
                      <Upload className="h-8 w-8 mx-auto mb-2 text-slate-400" />
                      <p className="text-sm text-slate-600 mb-2">
                        Drag and drop files here, or click to browse
                      </p>
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        onChange={(e) => e.target.files && handleFiles(Array.from(e.target.files))}
                        className="hidden"
                        accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.gif,.txt,.zip"
                      />
                      <Button 
                        type="button" 
                        variant="outline" 
                        size="sm" 
                        className="border-slate-300 text-slate-700 hover:bg-slate-50"
                        onClick={(e) => {
                          e.stopPropagation();
                          fileInputRef.current?.click();
                        }}
                      >
                        Browse Files
                      </Button>
                      <p className="text-xs text-slate-500 mt-2">Maximum file size: 10MB</p>
                    </div>
                    
                    {uploadedFiles.length > 0 && (
                      <div className="space-y-2">
                        {uploadedFiles.map((file, index) => (
                          <div key={index} className="flex items-center justify-between p-2 bg-white/70 rounded border border-slate-200">
                            <div className="flex items-center gap-2">
                              <Paperclip className="h-4 w-4 text-slate-400" />
                              <span className="text-sm text-slate-700">{file.name}</span>
                              <span className="text-xs text-slate-500">
                                ({(file.size / 1024 / 1024).toFixed(2)} MB)
                              </span>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => removeFile(index)}
                              className="text-red-500 hover:text-red-600"
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Submit Button */}
            <div className="flex gap-4 pt-6">
              <Button 
                type="submit" 
                disabled={submitting} 
                className="flex-1 bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white shadow-lg"
              >
                {submitting ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                    {requestType === 'incident' ? 'Submitting Incident Request...' : 'Submitting Service Request...'}
                  </>
                ) : (
                  <>
                    <CheckCircle className="h-4 w-4 mr-2" />
                    {requestType === 'incident' ? 'Submit Incident Request' : 'Submit Service Request'}
                  </>
                )}
              </Button>
              <Button 
                type="button" 
                variant="outline" 
                onClick={() => router.back()} 
                disabled={submitting}
                className="border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Cancel
              </Button>
            </div>
          </form>
        </div>
      </div>
    </SessionWrapper>
  );
}
