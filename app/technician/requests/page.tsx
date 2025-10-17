"use client";

import React from 'react';
import { useState, useEffect } from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { format } from 'date-fns';
import { 
  ArrowLeft, 
  Clock, 
  AlertCircle, 
  CheckCircle, 
  XCircle,
  Plus,
  RefreshCw,
  Search,
  Filter,
  FileText,
  Tag,
  Calendar,
  User,
  Info,
  ShoppingCart,
  Ticket
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { SessionWrapper } from '@/components/session-wrapper';
import { toast } from '@/hooks/use-toast';
import { getStatusColor, getPriorityColor, getApprovalStatusColor } from '@/lib/status-colors';
import { RequestsFilterDialog, FilterValues } from '@/components/technician/requests-filter-dialog';
import { X } from 'lucide-react';

interface RequestData {
  id: number;
  templateId: string;
  templateName: string;
  type: string;
  status: 'for_approval' | 'cancelled' | 'open' | 'on_hold' | 'resolved' | 'closed';
  priority?: 'Low' | 'Medium' | 'High' | 'Top';
  formData: any;
  attachments: string[];
  createdAt: string;
  updatedAt: string;
  approvals?: RequestApproval[];
  // Additional fields from API
  requestNumber?: string;
  subject?: string;
  description?: string;
  requester?: string;
  requesterName?: string;
  dueDate?: string;
  category?: string;
  subCategory?: string;
  // Template details for tooltip
  template?: {
    id: number;
    name: string;
    description?: string;
    fields?: any[];
  };
  // Assigned technician details - fetched from users table via assignedTechnicianId
  // This data comes from the database, NOT from formData, ensuring it's always current
  assignedTechnician?: {
    userId: number;
    name: string;          // from technician.displayName or user's full name
    email: string;         // from users.emp_email
    department: string | null;  // from users.department
    empCode: string | null;     // from users.emp_code
    position: string | null;    // from users.post_des
    isActive: boolean;     // from technician.isActive
  };
  // User details from API (includes requester info)
  user?: {
    id: number;
    emp_fname: string;
    emp_lname: string;
    emp_email: string;
    department: string;
    emp_code?: string;
    post_des?: string;
  };
}

interface RequestApproval {
  id: number;
  level: number;
  name: string;
  status: 'pending_approval' | 'for_clarification' | 'rejected' | 'approved';
  approverId?: number;
  approverName?: string;
  approverEmail?: string;
  sentOn?: string;
  actedOn?: string;
  comments?: string;
  isAutoApproval: boolean;
}

interface PaginationData {
  total: number;
  pages: number;
  current: number;
  limit?: number;
}

// Utility function to capitalize each word
const capitalizeWords = (str: string) => {
  return str
    .split(/[_\s-]+/) // Split by underscore, space, or dash
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
};

// Function to get row background color based on status
const getRowBackgroundColor = (status: string) => {
  switch (status) {
    case 'for_approval': return 'bg-orange-50/70 hover:bg-orange-100/70';
    case 'open': return 'bg-blue-50/70 hover:bg-blue-100/70';
    case 'on_hold': return 'bg-yellow-50/70 hover:bg-yellow-100/70';
    case 'resolved': return 'bg-green-50/70 hover:bg-green-100/70';
    case 'closed': return 'bg-gray-50/70 hover:bg-gray-100/70';
    case 'cancelled': return 'bg-red-50/70 hover:bg-red-100/70';
    default: return 'bg-white/50 hover:bg-white/70';
  }
};

// Function to determine the current approval status based on approvals array
const getCurrentApprovalStatus = (approvals?: RequestApproval[]): { status: string; level: string } => {
  if (!approvals || approvals.length === 0) {
    return { status: 'pending_approval', level: 'Level 1' };
  }

  // Sort approvals by level
  const sortedApprovals = [...approvals].sort((a, b) => a.level - b.level);
  
  // Check if any approval is rejected
  const rejectedApproval = sortedApprovals.find(approval => approval.status === 'rejected');
  if (rejectedApproval) {
    return { 
      status: 'rejected', 
      level: `${rejectedApproval.name || `Level ${rejectedApproval.level}`}` 
    };
  }

  // Check if any approval needs clarification
  const clarificationApproval = sortedApprovals.find(approval => approval.status === 'for_clarification');
  if (clarificationApproval) {
    return { 
      status: 'for_clarification', 
      level: `${clarificationApproval.name || `Level ${clarificationApproval.level}`}` 
    };
  }

  // Find the first pending approval (current active level)
  const pendingApproval = sortedApprovals.find(approval => approval.status === 'pending_approval');
  if (pendingApproval) {
    return { 
      status: 'pending_approval', 
      level: `${pendingApproval.name || `Level ${pendingApproval.level}`}` 
    };
  }

  // If all approvals are approved, return approved status
  const allApproved = sortedApprovals.every(approval => approval.status === 'approved');
  if (allApproved) {
    return { 
      status: 'approved', 
      level: 'All Levels' 
    };
  }

  // Default fallback
  return { status: 'pending_approval', level: 'Level 1' };
};

// Function to determine if approval status should be shown
const shouldShowApprovalStatus = (requestStatus: string, approvals?: RequestApproval[]): boolean => {
  // Show approval status when request has approval workflow
  if (!approvals || approvals.length === 0) {
    return false;
  }
  
  // Show for requests that are in approval process or have completed approval (approved or rejected)
  return requestStatus === 'for_approval' || 
         approvals.some(approval => approval.status === 'approved' || approval.status === 'rejected');
};

// Get status icon based on request status enum values
const getStatusIcon = (status: string) => {
  switch (status) {
    case 'for_approval': return <Clock className="h-4 w-4" />;
    case 'open': return <AlertCircle className="h-4 w-4" />;
    case 'on_hold': return <AlertCircle className="h-4 w-4" />;
    case 'resolved': return <CheckCircle className="h-4 w-4" />;
    case 'closed': return <CheckCircle className="h-4 w-4" />;
    case 'cancelled': return <XCircle className="h-4 w-4" />;
    // Legacy support for older status values
    case 'OPEN': return <Clock className="h-4 w-4" />;
    case 'IN_PROGRESS': return <AlertCircle className="h-4 w-4" />;
    case 'RESOLVED': return <CheckCircle className="h-4 w-4" />;
    case 'CLOSED': return <CheckCircle className="h-4 w-4" />;
    case 'REJECTED': return <XCircle className="h-4 w-4" />;
    default: return <FileText className="h-4 w-4" />;
  }
};

const formatDate = (dateString: string) => {
  // The database timestamp is already in Philippine time (+8 hours)
  // So we need to parse it without timezone conversion
  const date = new Date(dateString);
  
  // Format directly without timezone conversion since it's already Philippine time
  return date.toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
};

// Function to get template description for tooltip
const getTemplateTooltip = (request: RequestData) => {
  const details = [];
  
  // Add description from formData field 9 (Description field)
  const description = request.formData?.['9'];
  if (description) {
    // Remove HTML tags from rich text and decode HTML entities
    const cleanDescription = description
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .trim();
    
    if (cleanDescription && cleanDescription.length > 0) {
      // Limit description length for tooltip
      const truncatedDescription = cleanDescription.length > 200 
        ? cleanDescription.substring(0, 200) + '...' 
        : cleanDescription;
      details.push(`Description: ${truncatedDescription}`);
    }
  }
  
  // Add template description if available
  if (request.template?.description) {
    details.push(`Template Info: ${request.template.description}`);
  }
  
  // Add category if available
  const category = request.formData?.['6'] || request.category || request.formData?.category;
  if (category) {
    details.push(`Category: ${capitalizeWords(category)}`);
  }
  
  // Add priority
  const priority = request.formData?.['2'] || request.priority;
  if (priority) {
    details.push(`Priority: ${capitalizeWords(priority)}`);
  }
  
  // Add template type
  details.push(`Type: ${capitalizeWords(request.type || 'Service')}`);
  
  // Add template name - use the same fallback logic as the main display
  const templateName = request.formData?.['8'] || request.templateName || request.template?.name;
  if (templateName && templateName.trim() && templateName !== 'undefined') {
    details.push(`Template: ${templateName}`);
  }
  
  // Debug: Log the request data to see what's available
  if (process.env.NODE_ENV === 'development') {
    console.log('Request data for tooltip:', {
      id: request.id,
      templateName: request.templateName,
      template: request.template,
      formData: request.formData
    });
  }
  
  return details.length > 0 ? details.join('\n') : 'No additional information available';
};

export default function MyRequestsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const { data: session } = useSession();
  const [requests, setRequests] = useState<RequestData[]>([]);
  const [pagination, setPagination] = useState<PaginationData>({ total: 0, pages: 0, current: 1 });
  const [loading, setLoading] = useState(true);
  
  // Filter dialog state
  const [filterDialogOpen, setFilterDialogOpen] = useState(false);
  const [activeFilters, setActiveFilters] = useState<FilterValues>({});
  const [technicianNames, setTechnicianNames] = useState<Map<string, string>>(new Map());
  const [requesterNames, setRequesterNames] = useState<Map<string, string>>(new Map());
  const [departmentNames, setDepartmentNames] = useState<Map<string, string>>(new Map());
  const [templateNames, setTemplateNames] = useState<Map<string, string>>(new Map());
  const [categoryNames, setCategoryNames] = useState<Map<string, string>>(new Map());
  
  // Legacy filter states - kept for URL parameter compatibility
  const [statusFilter, setStatusFilter] = useState(() => {
    const statusParam = searchParams?.get('status');
    console.log('URL status parameter:', statusParam); // Debug log
    if (statusParam) {
      // Direct mapping since URL params now match the filter values
      const result = statusParam === 'for_approval' || statusParam === 'open' || 
             statusParam === 'on_hold' || statusParam === 'resolved' || 
             statusParam === 'closed' || statusParam === 'cancelled' 
             ? statusParam : 'all';
      console.log('Setting status filter to:', result); // Debug log
      return result;
    }
    return 'all';
  });
  
  const [typeFilter, setTypeFilter] = useState('all');
  
  const [approvalStatusFilter, setApprovalStatusFilter] = useState(() => {
    const approvalParam = searchParams?.get('approvals');
    if (approvalParam) {
      // Direct mapping since URL params now match the filter values
      return approvalParam === 'for_clarification' || approvalParam === 'pending_approval' ||
             approvalParam === 'approved' || approvalParam === 'rejected'
             ? approvalParam : 'ALL';
    }
    return 'ALL';
  });
  
  const [currentPage, setCurrentPage] = useState(1);
  
  // Check if user came from dashboard with specific filters (hide filter controls)
  // Only hide filters if explicitly coming from dashboard (fromDashboard=true)
  const isDashboardFilter = searchParams?.get('fromDashboard') === 'true' ||
                           searchParams?.get('assignedToCurrentUser') === 'true' ||
                           searchParams?.get('filter') === 'overdue' ||
                           searchParams?.get('filter') === 'due-today';
  
  // Simple view mode: my assigned requests vs all requests
  // Initialize from URL if available, otherwise default to 'assigned'
  const [viewMode, setViewMode] = useState<'assigned' | 'all'>(() => {
    const urlView = searchParams?.get('view');
    return (urlView === 'all' || urlView === 'assigned') ? urlView : 'assigned';
  });

  // Filter handlers
  const handleApplyFilters = (filters: FilterValues) => {
    setActiveFilters(filters);
    setCurrentPage(1); // Reset to first page when filters change
    
    // Update URL with filter parameters
    const params = new URLSearchParams(searchParams?.toString() || '');
    
    // Clear old filter params (except view)
    const keysToRemove = ['search', 'status', 'type', 'approvals', 'priority', 'assignedTechnicianId', 'requesterId', 'departmentId', 'templateId', 'categoryId', 'dateFrom', 'dateTo', 'dueFrom', 'dueTo', 'resolvedFrom', 'resolvedTo'];
    keysToRemove.forEach(key => params.delete(key));
    
    // Add new filter params
    if (filters.search) params.set('search', filters.search);
    if (filters.status) params.set('status', filters.status);
    if (filters.type) params.set('type', filters.type);
    if (filters.approvalStatus) params.set('approvals', filters.approvalStatus);
    if (filters.priority) params.set('priority', filters.priority);
    if (filters.assignedTechnicianId) params.set('assignedTechnicianId', filters.assignedTechnicianId);
    if (filters.requesterId) params.set('requesterId', filters.requesterId);
    if (filters.departmentId) params.set('departmentId', filters.departmentId);
    if (filters.templateId) params.set('templateId', filters.templateId);
    if (filters.categoryId) params.set('categoryId', filters.categoryId);
    if (filters.dateFrom) params.set('dateFrom', filters.dateFrom.toISOString().split('T')[0]);
    if (filters.dateTo) params.set('dateTo', filters.dateTo.toISOString().split('T')[0]);
    if (filters.dueFrom) params.set('dueFrom', filters.dueFrom.toISOString().split('T')[0]);
    if (filters.dueTo) params.set('dueTo', filters.dueTo.toISOString().split('T')[0]);
    if (filters.resolvedFrom) params.set('resolvedFrom', filters.resolvedFrom.toISOString().split('T')[0]);
    if (filters.resolvedTo) params.set('resolvedTo', filters.resolvedTo.toISOString().split('T')[0]);
    
    // Reset to page 1
    params.set('page', '1');
    
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const handleClearFilters = () => {
    setActiveFilters({});
    setCurrentPage(1);
    
    // Clear filter params from URL (keep only view)
    const params = new URLSearchParams();
    if (searchParams?.get('view')) {
      params.set('view', searchParams.get('view')!);
    }
    params.set('page', '1');
    
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const handleRemoveFilter = (filterKey: keyof FilterValues) => {
    setActiveFilters((prev) => {
      const newFilters = { ...prev };
      delete newFilters[filterKey];
      return newFilters;
    });
    setCurrentPage(1);
    
    // Remove specific filter from URL
    const params = new URLSearchParams(searchParams?.toString() || '');
    
    // Map filter keys to URL param names
    const urlParamMap: Record<string, string> = {
      search: 'search',
      status: 'status',
      type: 'type',
      approvalStatus: 'approvals',
      priority: 'priority',
      assignedTechnicianId: 'assignedTechnicianId',
      requesterId: 'requesterId',
      departmentId: 'departmentId',
      templateId: 'templateId',
      categoryId: 'categoryId',
      dateFrom: 'dateFrom',
      dateTo: 'dateTo',
      dueFrom: 'dueFrom',
      dueTo: 'dueTo',
      resolvedFrom: 'resolvedFrom',
      resolvedTo: 'resolvedTo'
    };
    
    const urlParam = urlParamMap[filterKey];
    if (urlParam) {
      params.delete(urlParam);
    }
    
    params.set('page', '1');
    
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  // Count active filters for badge
  const activeFilterCount = Object.keys(activeFilters).filter(
    (key) => activeFilters[key as keyof FilterValues] !== undefined
  ).length;

  // Initialize activeFilters from URL parameters on mount/navigation
  useEffect(() => {
    if (!searchParams) return;
    
    const urlFilters: FilterValues = {};
    
    // Read all filter parameters from URL
    const search = searchParams.get('search');
    const status = searchParams.get('status');
    const type = searchParams.get('type');
    const approvalStatus = searchParams.get('approvals');
    const priority = searchParams.get('priority');
    const assignedTechnicianId = searchParams.get('assignedTechnicianId');
    const requesterId = searchParams.get('requesterId');
    const departmentId = searchParams.get('departmentId');
    const templateId = searchParams.get('templateId');
    const categoryId = searchParams.get('categoryId');
    const dateFrom = searchParams.get('dateFrom');
    const dateTo = searchParams.get('dateTo');
    const dueFrom = searchParams.get('dueFrom');
    const dueTo = searchParams.get('dueTo');
    const resolvedFrom = searchParams.get('resolvedFrom');
    const resolvedTo = searchParams.get('resolvedTo');
    
    // Populate urlFilters only with non-null values
    if (search) urlFilters.search = search;
    if (status && status !== 'all') urlFilters.status = status;
    if (type && type !== 'all') urlFilters.type = type;
    if (approvalStatus && approvalStatus !== 'ALL') urlFilters.approvalStatus = approvalStatus;
    if (priority) urlFilters.priority = priority;
    if (assignedTechnicianId) urlFilters.assignedTechnicianId = assignedTechnicianId;
    if (requesterId) urlFilters.requesterId = requesterId;
    if (departmentId) urlFilters.departmentId = departmentId;
    if (templateId) urlFilters.templateId = templateId;
    if (categoryId) urlFilters.categoryId = categoryId;
    if (dateFrom) urlFilters.dateFrom = new Date(dateFrom);
    if (dateTo) urlFilters.dateTo = new Date(dateTo);
    if (dueFrom) urlFilters.dueFrom = new Date(dueFrom);
    if (dueTo) urlFilters.dueTo = new Date(dueTo);
    if (resolvedFrom) urlFilters.resolvedFrom = new Date(resolvedFrom);
    if (resolvedTo) urlFilters.resolvedTo = new Date(resolvedTo);
    
    // Check if urlFilters is different from activeFilters before updating
    const urlFiltersString = JSON.stringify(urlFilters);
    const activeFiltersString = JSON.stringify(activeFilters);
    
    if (urlFiltersString !== activeFiltersString) {
      console.log('🔄 Syncing filters from URL:', urlFilters);
      setActiveFilters(urlFilters);
    }
  }, [searchParams]); // Run when searchParams changes (including on back navigation)

  // Sync viewMode with URL parameter changes (from external navigation)
  useEffect(() => {
    const urlView = searchParams?.get('view');
    
    // Only update viewMode if URL parameter exists and is different from current state
    if (urlView && (urlView === 'all' || urlView === 'assigned') && urlView !== viewMode) {
      setViewMode(urlView);
    }
  }, [searchParams?.get('view')]); // Only depend on the view parameter

  // Process other URL parameters for filtering
  useEffect(() => {
    const urlStatus = searchParams?.get('status');
    const urlFilter = searchParams?.get('filter');
    
    // Set status filter from URL
    if (urlStatus) {
      if (urlStatus.includes(',')) {
        // Multiple statuses - show "all" in dropdown to indicate multiple
        setStatusFilter('all');
      } else {
        setStatusFilter(urlStatus);
      }
    }

    // Handle special filters (overdue, due-today)
    if (urlFilter) {
      if (urlFilter === 'overdue' || urlFilter === 'due-today') {
        // These filters should show open requests, so set status accordingly
        setStatusFilter('open');
      }
    }
  }, [searchParams]);

  // Fetch technician name when assignedTechnicianId filter is applied
  useEffect(() => {
    const fetchTechnicianName = async () => {
      if (activeFilters.assignedTechnicianId && 
          activeFilters.assignedTechnicianId !== 'unassigned' && 
          !technicianNames.has(activeFilters.assignedTechnicianId)) {
        try {
          const response = await fetch('/api/technicians');
          if (response.ok) {
            const data = await response.json();
            const nameMap = new Map<string, string>();
            data.technicians?.forEach((tech: any) => {
              nameMap.set(tech.userId.toString(), tech.displayName);
            });
            setTechnicianNames(nameMap);
          }
        } catch (error) {
          console.error('Error fetching technician names:', error);
        }
      }
    };
    
    fetchTechnicianName();
  }, [activeFilters.assignedTechnicianId]);

  // Fetch names for other filters when applied
  useEffect(() => {
    const fetchFilterNames = async () => {
      try {
        // Fetch requester names
        if (activeFilters.requesterId && !requesterNames.has(activeFilters.requesterId)) {
          const response = await fetch('/api/users?limit=500');
          if (response.ok) {
            const data = await response.json();
            const nameMap = new Map<string, string>();
            data.users?.forEach((user: any) => {
              nameMap.set(user.id.toString(), `${user.emp_fname} ${user.emp_lname}`.trim());
            });
            setRequesterNames(nameMap);
          }
        }

        // Fetch department names
        if (activeFilters.departmentId && !departmentNames.has(activeFilters.departmentId)) {
          const response = await fetch('/api/departments');
          if (response.ok) {
            const data = await response.json();
            const nameMap = new Map<string, string>();
            data.departments?.forEach((dept: any) => {
              nameMap.set(dept.id.toString(), dept.name);
            });
            setDepartmentNames(nameMap);
          }
        }

        // Fetch template names
        if (activeFilters.templateId && !templateNames.has(activeFilters.templateId)) {
          const response = await fetch('/api/templates?limit=200');
          if (response.ok) {
            const data = await response.json();
            const nameMap = new Map<string, string>();
            data.templates?.forEach((template: any) => {
              nameMap.set(template.id.toString(), template.name);
            });
            setTemplateNames(nameMap);
          }
        }

        // Fetch category names
        if (activeFilters.categoryId && !categoryNames.has(activeFilters.categoryId)) {
          const response = await fetch('/api/categories');
          if (response.ok) {
            const data = await response.json();
            const nameMap = new Map<string, string>();
            data.categories?.forEach((category: any) => {
              nameMap.set(category.id.toString(), category.name);
            });
            setCategoryNames(nameMap);
          }
        }
      } catch (error) {
        console.error('Error fetching filter names:', error);
      }
    };

    fetchFilterNames();
  }, [activeFilters.requesterId, activeFilters.departmentId, activeFilters.templateId, activeFilters.categoryId]);

  // Fetch requests - only when necessary dependencies change
  useEffect(() => {
    if (session) {
      console.log('🔄 Fetching requests with:', {
        viewMode,
        currentPage,
        statusFilter,
        typeFilter,
        activeFilters,
        urlParams: Object.fromEntries(searchParams?.entries() || [])
      });
      fetchRequests();
    }
  }, [session, currentPage, viewMode, statusFilter, typeFilter, activeFilters]); // Removed searchParams dependency to prevent double-fetch

  const fetchRequests = async () => {
    try {
      setLoading(true);
      
      // Build query parameters based on current viewMode state (not URL)
      let queryParams = `page=${currentPage}&limit=25`;
      
      console.log('📍 Fetching with viewMode:', viewMode);
      
      if (viewMode === 'assigned') {
        // Get URL filtering parameters for technician-specific filtering
        const urlStatus = searchParams?.get('status');
        const urlFilter = searchParams?.get('filter');
        const urlAssignedTechnicianId = searchParams?.get('assignedTechnicianId');
        const urlAssignedToCurrentUser = searchParams?.get('assignedToCurrentUser');
        
        if (urlStatus) {
          queryParams += `&status=${urlStatus}`;
        }
        if (urlFilter) {
          queryParams += `&filter=${urlFilter}`;
        }
        if (urlAssignedTechnicianId) {
          queryParams += `&assignedTechnicianId=${urlAssignedTechnicianId}`;
        }
        if (urlAssignedToCurrentUser) {
          queryParams += `&assignedToCurrentUser=${urlAssignedToCurrentUser}`;
        } else if (!urlAssignedTechnicianId) {
          // Only default to current user's assigned requests when no specific technician is requested
          queryParams += `&assignedToCurrentUser=true`;
        }
      } else {
        // For 'all' view mode, add status filter from URL or state
        const urlStatus = searchParams?.get('status');
        if (urlStatus) {
          queryParams += `&status=${urlStatus}`;
        } else if (statusFilter && statusFilter !== 'all') {
          queryParams += `&status=${statusFilter}`;
        }
      }
      
      // Add active filters from dialog
      if (activeFilters.status) {
        queryParams += `&status=${activeFilters.status}`;
      }
      if (activeFilters.type) {
        queryParams += `&type=${activeFilters.type}`;
      }
      if (activeFilters.approvalStatus) {
        queryParams += `&approvals=${activeFilters.approvalStatus}`;
      }
      if (activeFilters.priority) {
        queryParams += `&priority=${activeFilters.priority}`;
      }
      if (activeFilters.assignedTechnicianId) {
        queryParams += `&assignedTechnicianId=${activeFilters.assignedTechnicianId}`;
      }
      if (activeFilters.requesterId) {
        queryParams += `&requesterId=${activeFilters.requesterId}`;
      }
      if (activeFilters.departmentId) {
        queryParams += `&departmentId=${activeFilters.departmentId}`;
      }
      if (activeFilters.templateId) {
        queryParams += `&templateId=${activeFilters.templateId}`;
      }
      if (activeFilters.categoryId) {
        queryParams += `&categoryId=${activeFilters.categoryId}`;
      }
      if (activeFilters.dateFrom) {
        queryParams += `&dateFrom=${activeFilters.dateFrom.toISOString()}`;
      }
      if (activeFilters.dateTo) {
        queryParams += `&dateTo=${activeFilters.dateTo.toISOString()}`;
      }
      if (activeFilters.dueFrom) {
        queryParams += `&dueFrom=${activeFilters.dueFrom.toISOString()}`;
      }
      if (activeFilters.dueTo) {
        queryParams += `&dueTo=${activeFilters.dueTo.toISOString()}`;
      }
      if (activeFilters.resolvedFrom) {
        queryParams += `&resolvedFrom=${activeFilters.resolvedFrom.toISOString()}`;
      }
      if (activeFilters.resolvedTo) {
        queryParams += `&resolvedTo=${activeFilters.resolvedTo.toISOString()}`;
      }
      
      // Add search term
      if (activeFilters.search && activeFilters.search.trim()) {
        queryParams += `&search=${encodeURIComponent(activeFilters.search.trim())}`;
      }
      
      // Choose the API endpoint based on current viewMode state
      const apiEndpoint = viewMode === 'all' ? '/api/requests' : '/api/technician/requests';
      
      console.log('🔍 Final query params:', queryParams);
      console.log('🌐 API Endpoint:', apiEndpoint);
      
      const response = await fetch(`${apiEndpoint}?${queryParams}`);
      
      if (!response.ok) {
        throw new Error('Failed to fetch requests');
      }

      const data = await response.json();
      setRequests(data.requests || []);
      setPagination(data.pagination || { total: 0, pages: 0, current: 1 });
    } catch (error) {
      console.error('Error fetching requests:', error);
      toast({
        title: "Error",
        description: "Failed to load requests",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  // No longer needed - using server-side filtering
  // Apply client-side filtering similar to requests/view page
  const filteredRequests = requests; // Direct pass-through since API handles filtering

  const getStatusIcon = (status: string) => {
    switch (status.toLowerCase()) {
      case 'open': return <AlertCircle className="h-4 w-4" />;
      case 'in-progress': return <Clock className="h-4 w-4" />;
      case 'resolved': return <CheckCircle className="h-4 w-4" />;
      case 'closed': return <CheckCircle className="h-4 w-4" />;
      default: return <AlertCircle className="h-4 w-4" />;
    }
  };

  // Build the "from" URL with current filters to preserve state when navigating back
  const buildFromUrl = () => {
    const currentParams = new URLSearchParams();
    
    // Add all current search params to preserve the exact state
    if (searchParams) {
      searchParams.forEach((value, key) => {
        currentParams.set(key, value);
      });
    }
    
    // Don't add defaults - preserve exactly what's in the URL
    // The URL already has the correct view mode from when user selected it
    
    const queryString = currentParams.toString();
    return `/technician/requests${queryString ? `?${queryString}` : ''}`;
  };

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
  };

  if (loading) {
    return (
      <div className="min-h-screen">
        <div className="w-full">
          <div className="p-0 w-full">
            <div style={{ zoom: '0.8' }}>
              <div className="space-y-6 p-6">
                <div className="flex items-center justify-between">
                  <Skeleton className="h-8 w-48" />
                  <Skeleton className="h-10 w-32" />
                </div>
                <div className="flex gap-4">
                  <Skeleton className="h-10 flex-1" />
                  <Skeleton className="h-10 w-32" />
                  <Skeleton className="h-10 w-32" />
                  <Skeleton className="h-10 w-40" />
                </div>
                <div className="space-y-1">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <Skeleton key={i} className="h-16 w-full" />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <SessionWrapper>
      <div className="h-screen flex flex-col overflow-hidden">
        {/* Header - integrated into main layout */}
        <header className="bg-white/80 backdrop-blur-xl border-b border-slate-200/60 z-40 flex-shrink-0">
          <div className="w-full px-2 sm:px-4 lg:px-8">
            <div className="flex items-center justify-between h-14 sm:h-16">
              <div className="flex items-center gap-2 sm:gap-4">
                <div>
                  <h1 className="text-lg sm:text-2xl font-bold bg-gradient-to-r from-purple-600 to-blue-600 bg-clip-text text-transparent">
                    {viewMode === 'assigned' ? 'My Assigned' : 'All Requests'}
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-600 hidden sm:block">
                    {viewMode === 'assigned' 
                      ? 'View and manage requests assigned to you' 
                      : 'View and manage all service requests'
                    }
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  onClick={() => router.push('/requests/template?tab=service')}
                  className="bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white text-sm"
                  size="sm"
                >
                  <Plus className="h-4 w-4 mr-1 sm:mr-2" />
                  <span className="hidden sm:inline">New Request</span>
                  <span className="sm:hidden">New</span>
                </Button>
              </div>
            </div>
          </div>
        </header>

        {/* Content Area - No scroll here, scroll is in table */}
        <div className="flex-1 overflow-hidden">
          <div className="h-full">
            <div className="lg:zoom-90">
              <div className="space-y-3 sm:space-y-6 p-2 sm:p-4 lg:p-6 h-full flex flex-col">
                {/* URL Filter Indicators */}
                {searchParams?.get('assignedToCurrentUser') === 'true' && (
                  <div className="bg-blue-100 border border-blue-400 text-blue-700 px-3 sm:px-4 py-2 sm:py-3 rounded text-sm">
                    <strong>Showing: My Assigned Requests</strong>
                    <span className="ml-2 text-xs sm:text-sm"></span>
                    {searchParams.get('status') && (
                      <span className="ml-2 text-xs sm:text-sm">({searchParams.get('status')!.replace(',', ', ')})</span>
                    )}
                  </div>
                )}
                {searchParams?.get('assignedTechnicianId') && searchParams?.get('technicianName') && (
                  <div className="bg-green-100 border border-green-400 text-green-700 px-3 sm:px-4 py-2 sm:py-3 rounded text-sm">
                    <strong>Showing: Requests assigned to {searchParams.get('technicianName')}</strong>
                    {searchParams.get('status') && (
                      <span className="ml-2 text-xs sm:text-sm">({searchParams.get('status')!.replace(',', ', ')})</span>
                    )}
                    {searchParams.get('filter') === 'overdue' && (
                      <span className="ml-2 text-xs sm:text-sm">(overdue requests)</span>
                    )}
                  </div>
                )}
                {searchParams?.get('filter') === 'overdue' && !searchParams?.get('assignedTechnicianId') && (
                  <div className="bg-red-100 border border-red-400 text-red-700 px-3 sm:px-4 py-2 sm:py-3 rounded text-sm">
                    <strong>🚨 Showing: All Overdue Requests</strong>
                    <span className="ml-2 text-xs sm:text-sm">(requests past their due date)</span>
                  </div>
                )}
                {searchParams?.get('filter') === 'due-today' && (
                  <div className="bg-orange-100 border border-orange-400 text-orange-700 px-3 sm:px-4 py-2 sm:py-3 rounded text-sm">
                    <strong>📅 Showing: Requests Due Today</strong>
                    <span className="ml-2 text-xs sm:text-sm">(Open requests due today)</span>
                  </div>
                )}

                {/* Filters - Hidden when coming from dashboard */}
                {!isDashboardFilter && (
                  <div className="flex-shrink-0">
                    {/* Enhanced Filters */}
                    <div className="flex flex-col gap-3">
                      {/* View Mode + Search + Filter Button Row */}
                      <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                        {/* View Mode Filters - Responsive */}
                        <div className="flex items-center gap-2">
                          <Filter className="h-4 w-4 text-gray-500" />
                          <Select 
                            value={viewMode} 
                            onValueChange={(value: 'assigned' | 'all') => {
                              console.log('🔄 View mode changing from', viewMode, 'to', value);
                              
                              // Update state immediately
                              setViewMode(value);
                              
                              // Update URL to preserve filter when navigating
                              const params = new URLSearchParams(searchParams?.toString() || '');
                              params.set('view', value);
                              router.replace(`${pathname}?${params.toString()}`, { scroll: false });
                            }}
                          >
                            <SelectTrigger className="w-full sm:w-60 bg-white/50">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="assigned">My Assigned Requests</SelectItem>
                              <SelectItem value="all">All Requests</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        
                        <div className="hidden sm:block w-px h-6 bg-gray-300 mx-1"></div>
                        
                        {/* Add Filter Button */}
                        <Button
                          onClick={() => setFilterDialogOpen(true)}
                          variant="outline"
                          className="bg-white/50 relative flex-1 sm:flex-initial"
                        >
                          <Filter className="h-4 w-4 mr-2" />
                          <span className="hidden sm:inline">Filters & Search</span>
                          <span className="sm:hidden">Filter</span>
                          {activeFilterCount > 0 && (
                            <span className="ml-2 bg-blue-600 text-white text-xs rounded-full h-5 w-5 flex items-center justify-center">
                              {activeFilterCount}
                            </span>
                          )}
                        </Button>
                      </div>
                      
                      {/* Active Filter Chips */}
                      {activeFilterCount > 0 && (
                        <div className="flex flex-wrap gap-2 items-center">
                          <span className="text-sm text-gray-600">Active Filters:</span>
                          {activeFilters.search && (
                            <Badge variant="secondary" className="gap-1">
                              Search: "{activeFilters.search}"
                              <X
                                className="h-3 w-3 cursor-pointer hover:text-red-600"
                                onClick={() => handleRemoveFilter('search')}
                              />
                            </Badge>
                          )}
                          {activeFilters.status && (
                            <Badge variant="secondary" className="gap-1">
                              Status: {capitalizeWords(activeFilters.status)}
                              <X
                                className="h-3 w-3 cursor-pointer hover:text-red-600"
                                onClick={() => handleRemoveFilter('status')}
                              />
                            </Badge>
                          )}
                          {activeFilters.type && (
                            <Badge variant="secondary" className="gap-1">
                              Type: {capitalizeWords(activeFilters.type)}
                              <X
                                className="h-3 w-3 cursor-pointer hover:text-red-600"
                                onClick={() => handleRemoveFilter('type')}
                              />
                            </Badge>
                          )}
                          {activeFilters.approvalStatus && (
                            <Badge variant="secondary" className="gap-1">
                              Approval: {capitalizeWords(activeFilters.approvalStatus)}
                              <X
                                className="h-3 w-3 cursor-pointer hover:text-red-600"
                                onClick={() => handleRemoveFilter('approvalStatus')}
                              />
                            </Badge>
                          )}
                          {activeFilters.priority && (
                            <Badge variant="secondary" className="gap-1">
                              Priority: {capitalizeWords(activeFilters.priority)}
                              <X
                                className="h-3 w-3 cursor-pointer hover:text-red-600"
                                onClick={() => handleRemoveFilter('priority')}
                              />
                            </Badge>
                          )}
                          {activeFilters.assignedTechnicianId && (
                            <Badge variant="secondary" className="gap-1">
                              Technician: {activeFilters.assignedTechnicianId === 'unassigned' 
                                ? 'Unassigned' 
                                : (technicianNames.get(activeFilters.assignedTechnicianId) || `ID: ${activeFilters.assignedTechnicianId}`)}
                              <X
                                className="h-3 w-3 cursor-pointer hover:text-red-600"
                                onClick={() => handleRemoveFilter('assignedTechnicianId')}
                              />
                            </Badge>
                          )}
                          {activeFilters.requesterId && (
                            <Badge variant="secondary" className="gap-1">
                              Requester: {requesterNames.get(activeFilters.requesterId) || `ID: ${activeFilters.requesterId}`}
                              <X
                                className="h-3 w-3 cursor-pointer hover:text-red-600"
                                onClick={() => handleRemoveFilter('requesterId')}
                              />
                            </Badge>
                          )}
                          {activeFilters.departmentId && (
                            <Badge variant="secondary" className="gap-1">
                              Department: {departmentNames.get(activeFilters.departmentId) || `ID: ${activeFilters.departmentId}`}
                              <X
                                className="h-3 w-3 cursor-pointer hover:text-red-600"
                                onClick={() => handleRemoveFilter('departmentId')}
                              />
                            </Badge>
                          )}
                          {activeFilters.templateId && (
                            <Badge variant="secondary" className="gap-1">
                              Template: {templateNames.get(activeFilters.templateId) || `ID: ${activeFilters.templateId}`}
                              <X
                                className="h-3 w-3 cursor-pointer hover:text-red-600"
                                onClick={() => handleRemoveFilter('templateId')}
                              />
                            </Badge>
                          )}
                          {activeFilters.categoryId && (
                            <Badge variant="secondary" className="gap-1">
                              Category: {categoryNames.get(activeFilters.categoryId) || `ID: ${activeFilters.categoryId}`}
                              <X
                                className="h-3 w-3 cursor-pointer hover:text-red-600"
                                onClick={() => handleRemoveFilter('categoryId')}
                              />
                            </Badge>
                          )}
                          {activeFilters.dateFrom && (
                            <Badge variant="secondary" className="gap-1">
                              From: {format(activeFilters.dateFrom, 'MMM dd, yyyy')}
                              <X
                                className="h-3 w-3 cursor-pointer hover:text-red-600"
                                onClick={() => handleRemoveFilter('dateFrom')}
                              />
                            </Badge>
                          )}
                          {activeFilters.dateTo && (
                            <Badge variant="secondary" className="gap-1">
                              To: {format(activeFilters.dateTo, 'MMM dd, yyyy')}
                              <X
                                className="h-3 w-3 cursor-pointer hover:text-red-600"
                                onClick={() => handleRemoveFilter('dateTo')}
                              />
                            </Badge>
                          )}
                          {activeFilters.dueFrom && (
                            <Badge variant="secondary" className="gap-1">
                              Due From: {format(activeFilters.dueFrom, 'MMM dd, yyyy')}
                              <X
                                className="h-3 w-3 cursor-pointer hover:text-red-600"
                                onClick={() => handleRemoveFilter('dueFrom')}
                              />
                            </Badge>
                          )}
                          {activeFilters.dueTo && (
                            <Badge variant="secondary" className="gap-1">
                              Due To: {format(activeFilters.dueTo, 'MMM dd, yyyy')}
                              <X
                                className="h-3 w-3 cursor-pointer hover:text-red-600"
                                onClick={() => handleRemoveFilter('dueTo')}
                              />
                            </Badge>
                          )}
                          {activeFilters.resolvedFrom && (
                            <Badge variant="secondary" className="gap-1">
                              Resolved From: {format(activeFilters.resolvedFrom, 'MMM dd, yyyy')}
                              <X
                                className="h-3 w-3 cursor-pointer hover:text-red-600"
                                onClick={() => handleRemoveFilter('resolvedFrom')}
                              />
                            </Badge>
                          )}
                          {activeFilters.resolvedTo && (
                            <Badge variant="secondary" className="gap-1">
                              Resolved To: {format(activeFilters.resolvedTo, 'MMM dd, yyyy')}
                              <X
                                className="h-3 w-3 cursor-pointer hover:text-red-600"
                                onClick={() => handleRemoveFilter('resolvedTo')}
                              />
                            </Badge>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={handleClearFilters}
                            className="text-red-600 hover:text-red-700 hover:bg-red-50"
                          >
                            Clear All
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Request Count Display - Only show when there's no pagination */}
                {filteredRequests.length > 0 && pagination.pages <= 1 && (
                  <div className="flex items-center justify-between px-4 py-2 bg-white/50 border border-slate-200/60 rounded-lg">
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-slate-500" />
                      <span className="text-sm font-medium text-slate-700">
                        Showing {filteredRequests.length} {filteredRequests.length === 1 ? 'request' : 'requests'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Requests Table - Fixed height to ensure scrolling */}
                <div className="bg-white/70 backdrop-blur-sm border border-slate-200/60 rounded-lg overflow-hidden" 
                     style={{ height: '500px', minHeight: '400px', maxHeight: '500px' }}>
                  <div className="h-full flex flex-col">
                    {filteredRequests.length === 0 ? (
                      <div className="flex-1 flex items-center justify-center p-12">
                        <div className="text-center">
                          <FileText className="h-12 w-12 mx-auto text-slate-400 mb-4" />
                          <p className="text-slate-600 mb-2">No requests found</p>
                          <p className="text-sm text-slate-500">
                            {activeFilterCount > 0
                              ? 'Try adjusting your filters or search terms'
                              : 'Create your first request to get started'
                            }
                          </p>
                        </div>
                      </div>
                    ) : (
                      <>
                        {/* Desktop Table View - Hidden on mobile */}
                        <div className="hidden sm:flex sm:flex-col h-full">
                          {/* Fixed Header */}
                          <div className="bg-slate-50 border-b border-slate-200 flex-shrink-0">
                            <div
                              className="grid gap-2 px-3 py-3 text-sm font-medium text-slate-700"
                              style={{
                                gridTemplateColumns:
                                  "60px 2fr 1.5fr 1fr 1fr 1fr 1.5fr 1.5fr 1.5fr",
                              }}
                            >
                              <div>ID</div>
                              <div>Subject</div>
                              <div>Requester</div>
                              <div>Approval Status</div>
                              <div>Request Status</div>
                              <div>Priority</div>
                              <div>DueBy Date</div>
                              <div>Created Date</div>
                              <div>Assigned To</div>
                            </div>
                          </div>

                          {/* Scrollable Content */}
                          <div className="flex-1 overflow-y-auto reports-table-scroll">
                            <div className="divide-y divide-slate-200">
                            {filteredRequests.map((request) => {
                              const { status: currentApprovalStatus } =
                                getCurrentApprovalStatus(request.approvals);
                              const showApprovalStatus = shouldShowApprovalStatus(
                                request.status,
                                request.approvals
                              );

                              return (
                                <TooltipProvider key={request.id}>
                                  <Link
                                    href={`/requests/view/${request.id}?from=${encodeURIComponent(buildFromUrl())}`}
                                    className={`grid gap-2 px-3 py-3 transition-all duration-200 cursor-pointer border-l-4 border-transparent hover:border-blue-400 ${getRowBackgroundColor(
                                      request.status
                                    )}`}
                                    style={{
                                      gridTemplateColumns:
                                        "60px 2fr 1.5fr 1fr 1fr 1fr 1.5fr 1.5fr 1.5fr",
                                    }}
                                    title="Click to view request details"
                                  >
                                    {/* ID */}
                                    <div className="flex items-center gap-2">
                                      {/* Type Icon - Get type from formData[4] */}
                                      {(() => {
                                        const requestType = request.formData?.['4']?.toLowerCase() || request.type?.toLowerCase() || 'unknown';
                                        
                                        // Debug logging for first few requests
                                        if (requests.indexOf(request) < 3) {
                                          console.log(`Request ${request.id}: formData[4]="${request.formData?.['4']}", type="${request.type}", using="${requestType}"`);
                                        }
                                        
                                        if (requestType === 'service') {
                                          return <ShoppingCart className="h-4 w-4 text-blue-600" />;
                                        } else if (requestType === 'incident') {
                                          return <Ticket className="h-4 w-4 text-red-600" />;
                                        } else {
                                          return <FileText className="h-4 w-4 text-gray-500" />;
                                        }
                                      })()}
                                      <span className="text-sm font-mono font-medium">
                                        #{request.id}
                                      </span>
                                    </div>

                                    {/* Subject */}
                                    <div className="flex items-center">
                                      <Tooltip>
                                        <TooltipTrigger asChild>
                                          <p className="font-medium text-sm break-words cursor-help">
                                            {request.formData?.["8"] ||
                                              request.subject ||
                                              request.templateName ||
                                              "-"}
                                          </p>
                                        </TooltipTrigger>
                                        <TooltipContent 
                                          className="max-w-sm p-3 bg-white border border-gray-200 shadow-lg z-[9999]" 
                                          side="bottom" 
                                          align="start"
                                          sideOffset={5}
                                        >
                                          <div className="text-sm whitespace-pre-line leading-relaxed">
                                            {getTemplateTooltip(request)}
                                          </div>
                                        </TooltipContent>
                                      </Tooltip>
                                    </div>

                                    {/* Requester */}
                                    <div>
                                      <p className="font-medium text-sm break-words">
                                        {request.user ? 
                                          `${request.user.emp_fname} ${request.user.emp_lname}` :
                                          request.requesterName ||
                                          request.formData?.["1"] ||
                                          "-"}
                                      </p>
                                      <p className="text-xs text-gray-500 break-words">
                                        {request.user?.department || "-"}
                                      </p>
                                    </div>

                                    {/* Approval Status */}
                                    <div className="flex items-center">
                                      {showApprovalStatus ? (
                                        <Badge
                                          className={`${getApprovalStatusColor(
                                            currentApprovalStatus
                                          )} border-0 text-xs px-1.5 py-0.5`}
                                        >
                                          {capitalizeWords(currentApprovalStatus)}
                                        </Badge>
                                      ) : (
                                        <span className="text-gray-400 text-xs">N/A</span>
                                      )}
                                    </div>

                                    {/* Request Status */}
                                    <div className="flex items-center">
                                      <Badge
                                        className={`${getStatusColor(
                                          request.status
                                        )} border-0 text-xs px-1.5 py-0.5`}
                                      >
                                        <span className="flex items-center gap-1">
                                          {getStatusIcon(request.status)}
                                          {capitalizeWords(request.status)}
                                        </span>
                                      </Badge>
                                    </div>

                                    {/* Priority */}
                                    <div className="flex items-center">
                                      <Badge
                                        className={`${getPriorityColor(
                                          request.formData?.["2"] ||
                                            request.priority ||
                                            "Medium"
                                        )} border-0 text-xs px-1.5 py-0.5`}
                                      >
                                        {capitalizeWords(
                                          request.formData?.["2"] ||
                                            request.priority ||
                                            "-"
                                        )}
                                      </Badge>
                                    </div>

                                    {/* DueBy Date */}
                                    <div className="flex items-center gap-1 text-gray-600 break-words leading-tight">
                                      <Calendar className="h-3 w-3 flex-shrink-0" />
                                      <span className="text-sm break-words">
                                        {request.formData?.slaDueDate
                                          ? formatDate(request.formData.slaDueDate)
                                          : "-"}
                                      </span>
                                    </div>

                                    {/* Created Date */}
                                    <div className="flex items-center gap-1 text-gray-600 break-words leading-tight">
                                      <Calendar className="h-3 w-3 flex-shrink-0" />
                                      <span className="text-sm break-words">
                                        {formatDate(new Date(new Date(request.createdAt).getTime() - 8 * 60 * 60 * 1000).toISOString())}
                                      </span>
                                    </div>

                                    {/* Assigned To */}
                                    <div className="flex items-center gap-1 leading-tight">
                                      <User className="h-3 w-3 text-gray-500 flex-shrink-0" />
                                      <span className="text-sm break-words">
                                        {request.assignedTechnician ? (
                                          <span title={`${request.assignedTechnician.email}\n${request.assignedTechnician.department || ''}`}>
                                            {request.assignedTechnician.name}
                                          </span>
                                        ) : "-"}
                                      </span>
                                    </div>
                                  </Link>
                                </TooltipProvider>
                              );
                            })}
                          </div>
                        </div>
                        </div>

                        {/* Mobile Card View - Visible only on mobile */}
                        <div className="sm:hidden flex-1 overflow-y-auto reports-table-scroll p-2 space-y-2">
                          {filteredRequests.map((request) => {
                            const { status: currentApprovalStatus } =
                              getCurrentApprovalStatus(request.approvals);
                            const showApprovalStatus = shouldShowApprovalStatus(
                              request.status,
                              request.approvals
                            );

                            return (
                              <Link
                                key={request.id}
                                href={`/requests/view/${request.id}?from=${encodeURIComponent(buildFromUrl())}`}
                                className={`block bg-white border border-slate-200 rounded-lg p-3 cursor-pointer transition-all duration-200 hover:shadow-md ${getRowBackgroundColor(
                                  request.status
                                )}`}
                              >
                                {/* Header Row */}
                                <div className="flex items-start justify-between mb-2">
                                  <div className="flex items-center gap-2">
                                    {/* Type Icon */}
                                    {(() => {
                                      const requestType = request.formData?.['4']?.toLowerCase() || request.type?.toLowerCase() || 'unknown';
                                      
                                      if (requestType === 'service') {
                                        return <ShoppingCart className="h-4 w-4 text-blue-600" />;
                                      } else if (requestType === 'incident') {
                                        return <Ticket className="h-4 w-4 text-red-600" />;
                                      } else {
                                        return <FileText className="h-4 w-4 text-gray-500" />;
                                      }
                                    })()}
                                    <span className="text-sm font-mono font-bold text-blue-600">
                                      #{request.id}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <Badge
                                      className={`${getStatusColor(
                                        request.status
                                      )} border-0 text-xs px-2 py-1`}
                                    >
                                      <span className="flex items-center gap-1">
                                        {getStatusIcon(request.status)}
                                        {capitalizeWords(request.status)}
                                      </span>
                                    </Badge>
                                  </div>
                                </div>

                                {/* Subject */}
                                <div className="mb-2">
                                  <p className="font-medium text-sm text-gray-900 leading-tight">
                                    {request.formData?.["8"] ||
                                      request.subject ||
                                      request.templateName ||
                                      "-"}
                                  </p>
                                </div>

                                {/* Key Information Grid */}
                                <div className="grid grid-cols-2 gap-2 text-xs">
                                  <div>
                                    <span className="text-gray-500">Requester:</span>
                                    <p className="font-medium text-gray-900 truncate">
                                      {request.user ? 
                                        `${request.user.emp_fname} ${request.user.emp_lname}` :
                                        request.requesterName ||
                                        request.formData?.["1"] ||
                                        "-"}
                                    </p>
                                  </div>
                                  <div>
                                    <span className="text-gray-500">Priority:</span>
                                    <Badge
                                      className={`${getPriorityColor(
                                        request.formData?.["2"] ||
                                          request.priority ||
                                          "Medium"
                                      )} border-0 text-xs px-1.5 py-0.5 ml-1`}
                                    >
                                      {capitalizeWords(
                                        request.formData?.["2"] ||
                                          request.priority ||
                                          "-"
                                      )}
                                    </Badge>
                                  </div>
                                  <div>
                                    <span className="text-gray-500">Due Date:</span>
                                    <p className="font-medium text-gray-900">
                                      {request.formData?.slaDueDate
                                        ? formatDate(request.formData.slaDueDate)
                                        : "-"}
                                    </p>
                                  </div>
                                  <div>
                                    <span className="text-gray-500">Created:</span>
                                    <p className="font-medium text-gray-900">
                                      {formatDate(new Date(new Date(request.createdAt).getTime() - 8 * 60 * 60 * 1000).toISOString())}
                                    </p>
                                  </div>
                                  {showApprovalStatus && (
                                    <>
                                      <div>
                                        <span className="text-gray-500">Approval:</span>
                                        <Badge
                                          className={`${getApprovalStatusColor(
                                            currentApprovalStatus
                                          )} border-0 text-xs px-1.5 py-0.5 ml-1`}
                                        >
                                          {capitalizeWords(currentApprovalStatus)}
                                        </Badge>
                                      </div>
                                    </>
                                  )}
                                  <div>
                                    <span className="text-gray-500">Assigned To:</span>
                                    <p className="font-medium text-gray-900 truncate">
                                      {request.assignedTechnician ? (
                                        <span title={`${request.assignedTechnician.email}\n${request.assignedTechnician.department || ''}`}>
                                          {request.assignedTechnician.name}
                                        </span>
                                      ) : "-"}
                                    </p>
                                  </div>
                                </div>
                              </Link>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Pagination - Fixed at bottom */}
                {pagination.pages > 1 && (
                  <div className="flex-shrink-0 bg-white/70 backdrop-blur-sm border border-slate-200/60 rounded-lg p-4">
                    <div className="flex items-center justify-between">
                      <p className="text-sm text-slate-600">
                        Showing {((currentPage - 1) * 25) + 1} to {Math.min(currentPage * 25, pagination.total)} of {pagination.total} requests
                      </p>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handlePageChange(currentPage - 1)}
                          disabled={currentPage <= 1}
                          className="border-slate-300 text-slate-700 hover:bg-slate-50"
                        >
                          Previous
                        </Button>
                        
                        {/* Page Numbers */}
                        {pagination.pages <= 7 ? (
                          // Show all pages if 7 or fewer
                          Array.from({ length: pagination.pages }, (_, i) => i + 1).map((page) => (
                            <Button
                              key={page}
                              variant={currentPage === page ? "default" : "outline"}
                              size="sm"
                              onClick={() => handlePageChange(page)}
                              className={currentPage === page 
                                ? "bg-blue-600 text-white" 
                                : "border-slate-300 text-slate-700 hover:bg-slate-50"
                              }
                            >
                              {page}
                            </Button>
                          ))
                        ) : (
                          // Show condensed pagination for many pages
                          <>
                            {currentPage > 3 && (
                              <>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handlePageChange(1)}
                                  className="border-slate-300 text-slate-700 hover:bg-slate-50"
                                >
                                  1
                                </Button>
                                {currentPage > 4 && <span className="text-slate-500">...</span>}
                              </>
                            )}
                            
                            {Array.from({ length: Math.min(5, pagination.pages) }, (_, i) => {
                              const page = Math.max(1, Math.min(pagination.pages - 4, currentPage - 2)) + i;
                              if (page <= pagination.pages) {
                                return (
                                  <Button
                                    key={page}
                                    variant={currentPage === page ? "default" : "outline"}
                                    size="sm"
                                    onClick={() => handlePageChange(page)}
                                    className={currentPage === page 
                                      ? "bg-blue-600 text-white" 
                                      : "border-slate-300 text-slate-700 hover:bg-slate-50"
                                    }
                                  >
                                    {page}
                                  </Button>
                                );
                              }
                              return null;
                            })}
                            
                            {currentPage < pagination.pages - 2 && (
                              <>
                                {currentPage < pagination.pages - 3 && <span className="text-slate-500">...</span>}
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handlePageChange(pagination.pages)}
                                  className="border-slate-300 text-slate-700 hover:bg-slate-50"
                                >
                                  {pagination.pages}
                                </Button>
                              </>
                            )}
                          </>
                        )}
                        
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handlePageChange(currentPage + 1)}
                          disabled={currentPage >= pagination.pages}
                          className="border-slate-300 text-slate-700 hover:bg-slate-50"
                        >
                          Next
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Dialog */}
      <RequestsFilterDialog
        open={filterDialogOpen}
        onOpenChange={setFilterDialogOpen}
        currentFilters={activeFilters}
        onApplyFilters={handleApplyFilters}
        onClearFilters={handleClearFilters}
      />
    </SessionWrapper>
  );
}