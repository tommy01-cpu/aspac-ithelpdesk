"use client";

import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Calendar } from '@/components/ui/calendar';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { CalendarIcon } from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';

export interface FilterValues {
  search?: string;
  status?: string;
  type?: string;
  approvalStatus?: string;
  priority?: string;
  dateFrom?: Date;
  dateTo?: Date;
  dueFrom?: Date;
  dueTo?: Date;
  resolvedFrom?: Date;
  resolvedTo?: Date;
  assignedTechnicianId?: string;
  requesterId?: string;
  departmentId?: string;
  templateId?: string;
  categoryId?: string;
}

interface Technician {
  userId: number;
  displayName: string;
  email: string;
}

interface User {
  id: number;
  emp_fname: string;
  emp_lname: string;
  emp_email: string;
  department?: string;
}

interface Department {
  id: number;
  name: string;
}

interface Template {
  id: number;
  name: string;
  type: string;
}

interface Category {
  id: number;
  name: string;
}

interface RequestsFilterDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentFilters: FilterValues;
  onApplyFilters: (filters: FilterValues) => void;
  onClearFilters: () => void;
}

export function RequestsFilterDialog({
  open,
  onOpenChange,
  currentFilters,
  onApplyFilters,
  onClearFilters,
}: RequestsFilterDialogProps) {
  const [filters, setFilters] = useState<FilterValues>(currentFilters);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [loadingTechnicians, setLoadingTechnicians] = useState(false);
  const [users, setUsers] = useState<User[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loadingDepartments, setLoadingDepartments] = useState(false);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loadingCategories, setLoadingCategories] = useState(false);

  // Fetch all dropdown data when dialog opens
  useEffect(() => {
    if (open) {
      if (technicians.length === 0) fetchTechnicians();
      if (users.length === 0) fetchUsers();
      if (departments.length === 0) fetchDepartments();
      if (templates.length === 0) fetchTemplates();
      if (categories.length === 0) fetchCategories();
    }
  }, [open]);

  const fetchTechnicians = async () => {
    try {
      setLoadingTechnicians(true);
      const response = await fetch('/api/technicians');
      if (response.ok) {
        const data = await response.json();
        setTechnicians(data.technicians || []);
      }
    } catch (error) {
      console.error('Error fetching technicians:', error);
    } finally {
      setLoadingTechnicians(false);
    }
  };

  const fetchUsers = async () => {
    try {
      setLoadingUsers(true);
      const response = await fetch('/api/users?limit=500');
      if (response.ok) {
        const data = await response.json();
        setUsers(data.users || []);
      }
    } catch (error) {
      console.error('Error fetching users:', error);
    } finally {
      setLoadingUsers(false);
    }
  };

  const fetchDepartments = async () => {
    try {
      setLoadingDepartments(true);
      const response = await fetch('/api/departments');
      if (response.ok) {
        const data = await response.json();
        setDepartments(data.departments || []);
      }
    } catch (error) {
      console.error('Error fetching departments:', error);
    } finally {
      setLoadingDepartments(false);
    }
  };

  const fetchTemplates = async () => {
    try {
      setLoadingTemplates(true);
      const response = await fetch('/api/templates?limit=200');
      if (response.ok) {
        const data = await response.json();
        setTemplates(data.templates || []);
      }
    } catch (error) {
      console.error('Error fetching templates:', error);
    } finally {
      setLoadingTemplates(false);
    }
  };

  const fetchCategories = async () => {
    try {
      setLoadingCategories(true);
      const response = await fetch('/api/categories');
      if (response.ok) {
        const data = await response.json();
        setCategories(data.categories || []);
      }
    } catch (error) {
      console.error('Error fetching categories:', error);
    } finally {
      setLoadingCategories(false);
    }
  };

  const handleApply = () => {
    onApplyFilters(filters);
    onOpenChange(false);
  };

  const handleClear = () => {
    setFilters({});
    onClearFilters();
    onOpenChange(false);
  };

  const updateFilter = (key: keyof FilterValues, value: any) => {
    setFilters((prev) => ({
      ...prev,
      [key]: value === 'all' || value === 'ALL' ? undefined : value,
    }));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[1100px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Filter Reports</DialogTitle>
          <DialogDescription>
            Apply filters to narrow down your search results. Only selected filters will be applied.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-4">
          {/* Search Field */}
          <div className="grid gap-2">
            <Label htmlFor="search">Search</Label>
            <Input
              id="search"
              placeholder="Search by ID, subject, description, or requester..."
              value={filters.search || ''}
              onChange={(e) => updateFilter('search', e.target.value || undefined)}
            />
            <p className="text-xs text-muted-foreground">
              Search across request ID, subject, description, and requester name
            </p>
          </div>

          {/* Row 1: Request Type, Status, Approval Status */}
          <div className="grid grid-cols-3 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="type">Request Type</Label>
              <Select
                value={filters.type || 'all'}
                onValueChange={(value) => updateFilter('type', value)}
              >
                <SelectTrigger id="type">
                  <SelectValue placeholder="All Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  <SelectItem value="service">Service</SelectItem>
                  <SelectItem value="incident">Incident</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="status">Status</Label>
              <Select
                value={filters.status || 'all'}
                onValueChange={(value) => updateFilter('status', value)}
              >
                <SelectTrigger id="status">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="for_approval">For Approval</SelectItem>
                  <SelectItem value="open">Open</SelectItem>
                  <SelectItem value="on_hold">On Hold</SelectItem>
                  <SelectItem value="resolved">Resolved</SelectItem>
                  <SelectItem value="closed">Closed</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="approvalStatus">Approval Status</Label>
              <Select
                value={filters.approvalStatus || 'ALL'}
                onValueChange={(value) => updateFilter('approvalStatus', value)}
              >
                <SelectTrigger id="approvalStatus">
                  <SelectValue placeholder="All Approval Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Approval Status</SelectItem>
                  <SelectItem value="pending_approval">Pending Approval</SelectItem>
                  <SelectItem value="for_clarification">For Clarification</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  <SelectItem value="rejected">Rejected</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Row 2: Mode, Priority, Requester */}
          <div className="grid grid-cols-3 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="mode">Mode</Label>
              <Select
                value="all"
                onValueChange={(value) => {}}
              >
                <SelectTrigger id="mode">
                  <SelectValue placeholder="All Modes" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Modes</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="priority">Priority</Label>
              <Select
                value={filters.priority || 'all'}
                onValueChange={(value) => updateFilter('priority', value)}
              >
                <SelectTrigger id="priority">
                  <SelectValue placeholder="All Priorities" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Priorities</SelectItem>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="top">Top</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="requester">Requester</Label>
              <Select
                value={filters.requesterId || 'all'}
                onValueChange={(value) => updateFilter('requesterId', value)}
                disabled={loadingUsers}
              >
                <SelectTrigger id="requester">
                  <SelectValue placeholder={loadingUsers ? "Loading..." : "All Requesters"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Requesters</SelectItem>
                  {users.map((user) => (
                    <SelectItem key={user.id} value={user.id.toString()}>
                      {`${user.emp_fname} ${user.emp_lname}`.trim()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Row 3: Department, Technician, Service Category */}
          <div className="grid grid-cols-3 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="department">Department</Label>
              <Select
                value={filters.departmentId || 'all'}
                onValueChange={(value) => updateFilter('departmentId', value)}
                disabled={loadingDepartments}
              >
                <SelectTrigger id="department">
                  <SelectValue placeholder={loadingDepartments ? "Loading..." : "All Departments"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Departments</SelectItem>
                  {departments.map((dept) => (
                    <SelectItem key={dept.id} value={dept.id.toString()}>
                      {dept.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="assignedTechnician">Technician</Label>
              <Select
                value={filters.assignedTechnicianId || 'all'}
                onValueChange={(value) => updateFilter('assignedTechnicianId', value)}
                disabled={loadingTechnicians}
              >
                <SelectTrigger id="assignedTechnician">
                  <SelectValue placeholder={loadingTechnicians ? "Loading..." : "All Technicians"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Technicians</SelectItem>
                  <SelectItem value="unassigned">Unassigned</SelectItem>
                  {technicians.map((tech) => (
                    <SelectItem key={tech.userId} value={tech.userId.toString()}>
                      {tech.displayName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="category">Service Category</Label>
              <Select
                value={filters.categoryId || 'all'}
                onValueChange={(value) => updateFilter('categoryId', value)}
                disabled={loadingCategories}
              >
                <SelectTrigger id="category">
                  <SelectValue placeholder={loadingCategories ? "Loading..." : "All Service Categories"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Service Categories</SelectItem>
                  {categories.map((category) => (
                    <SelectItem key={category.id} value={category.id.toString()}>
                      {category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Row 4: Request Template, Created From, Created To */}
          <div className="grid grid-cols-3 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="template">Request Template</Label>
              <Select
                value={filters.templateId || 'all'}
                onValueChange={(value) => updateFilter('templateId', value)}
                disabled={loadingTemplates}
              >
                <SelectTrigger id="template">
                  <SelectValue placeholder={loadingTemplates ? "Loading..." : "All Templates"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Templates</SelectItem>
                  {templates.map((template) => (
                    <SelectItem key={template.id} value={template.id.toString()}>
                      {template.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="dateFrom">Created From</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    id="dateFrom"
                    variant="outline"
                    className={cn(
                      'w-full justify-start text-left font-normal',
                      !filters.dateFrom && 'text-muted-foreground'
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {filters.dateFrom ? (
                      format(filters.dateFrom, 'MM/dd/yyyy')
                    ) : (
                      <span>mm/dd/yyyy</span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={filters.dateFrom}
                    onSelect={(date) => updateFilter('dateFrom', date)}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="dateTo">Created To</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    id="dateTo"
                    variant="outline"
                    className={cn(
                      'w-full justify-start text-left font-normal',
                      !filters.dateTo && 'text-muted-foreground'
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {filters.dateTo ? (
                      format(filters.dateTo, 'MM/dd/yyyy')
                    ) : (
                      <span>mm/dd/yyyy</span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={filters.dateTo}
                    onSelect={(date) => updateFilter('dateTo', date)}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>
          </div>

          {/* Row 5: Empty, Due By From, Due By To */}
          <div className="grid grid-cols-3 gap-4">
            <div></div>
            <div className="grid gap-2">
              <Label htmlFor="dueFrom">Due By From</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    id="dueFrom"
                    variant="outline"
                    className={cn(
                      'w-full justify-start text-left font-normal',
                      !filters.dueFrom && 'text-muted-foreground'
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {filters.dueFrom ? (
                      format(filters.dueFrom, 'MM/dd/yyyy')
                    ) : (
                      <span>mm/dd/yyyy</span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={filters.dueFrom}
                    onSelect={(date) => updateFilter('dueFrom', date)}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="dueTo">Due By To</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    id="dueTo"
                    variant="outline"
                    className={cn(
                      'w-full justify-start text-left font-normal',
                      !filters.dueTo && 'text-muted-foreground'
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {filters.dueTo ? (
                      format(filters.dueTo, 'MM/dd/yyyy')
                    ) : (
                      <span>mm/dd/yyyy</span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={filters.dueTo}
                    onSelect={(date) => updateFilter('dueTo', date)}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>
          </div>

          {/* Row 6: Empty, Resolved From, Resolved To */}
          <div className="grid grid-cols-3 gap-4">
            <div></div>
            <div className="grid gap-2">
              <Label htmlFor="resolvedFrom">Resolved From</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    id="resolvedFrom"
                    variant="outline"
                    className={cn(
                      'w-full justify-start text-left font-normal',
                      !filters.resolvedFrom && 'text-muted-foreground'
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {filters.resolvedFrom ? (
                      format(filters.resolvedFrom, 'MM/dd/yyyy')
                    ) : (
                      <span>mm/dd/yyyy</span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={filters.resolvedFrom}
                    onSelect={(date) => updateFilter('resolvedFrom', date)}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="resolvedTo">Resolved To</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    id="resolvedTo"
                    variant="outline"
                    className={cn(
                      'w-full justify-start text-left font-normal',
                      !filters.resolvedTo && 'text-muted-foreground'
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {filters.resolvedTo ? (
                      format(filters.resolvedTo, 'MM/dd/yyyy')
                    ) : (
                      <span>mm/dd/yyyy</span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={filters.resolvedTo}
                    onSelect={(date) => updateFilter('resolvedTo', date)}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleApply}>Apply Filters</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
