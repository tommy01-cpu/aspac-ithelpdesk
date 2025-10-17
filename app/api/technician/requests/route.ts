import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { prisma } from '@/lib/prisma';
import { authOptions } from '@/lib/auth';
import { Prisma } from '@prisma/client';

export async function GET(request: Request) {
  try {
    console.log('GET /api/technician/requests called');
    
    const session = await getServerSession(authOptions);
    
    if (!session?.user) {
      console.log('No session or user found');
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    console.log('Session user:', JSON.stringify(session.user, null, 2));

    // For testing, let's first get ALL requests to see what's in the database
    const allRequests = await prisma.request.findMany({
      take: 10,
      select: {
        id: true,
        formData: true,
        status: true,
        templateId: true
      }
    });

    console.log('All requests in DB:', JSON.stringify(allRequests, null, 2));

    // Check if user is a technician
    if (!session.user.isTechnician) {
      return NextResponse.json({ error: 'Access denied - technician role required' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const limit = Number(searchParams.get('limit')) || 50;
    const page = Number(searchParams.get('page')) || 1;
    const skip = (page - 1) * limit;
    
    // Get filtering parameters
    const statusFilter = searchParams.get('status') || searchParams.get('filter');
    const assignedTechnicianId = searchParams.get('assignedTechnicianId');
    const assignedToCurrentUser = searchParams.get('assignedToCurrentUser');
    const departmentId = searchParams.get('departmentId');
    const departmentHead = searchParams.get('departmentHead');
    const approvalFilter = searchParams.get('approvals');
    const searchTerm = searchParams.get('search');
    const typeFilter = searchParams.get('type');
    const priorityFilter = searchParams.get('priority');
    const dateFrom = searchParams.get('dateFrom');
    const dateTo = searchParams.get('dateTo');
    const dueFrom = searchParams.get('dueFrom');
    const dueTo = searchParams.get('dueTo');
    const resolvedFrom = searchParams.get('resolvedFrom');
    const resolvedTo = searchParams.get('resolvedTo');
    const requesterId = searchParams.get('requesterId');
    const templateId = searchParams.get('templateId');
    const categoryId = searchParams.get('categoryId');

    console.log('🔍 DEBUG: Filtering parameters:', {
      statusFilter,
      assignedTechnicianId,
      assignedToCurrentUser,
      departmentId,
      departmentHead,
      approvalFilter,
      searchTerm,
      typeFilter,
      priorityFilter,
      dateFrom,
      dateTo,
      dueFrom,
      dueTo,
      resolvedFrom,
      resolvedTo,
      requesterId,
      templateId,
      categoryId
    });

    // Get current user's technician record
    const currentTechnician = await prisma.technician.findFirst({
      where: {
        user: {
          emp_email: session.user.email
        },
        isActive: true
      },
      include: {
        user: true  // Include user data to get the user ID
      }
    });

    console.log('Current technician:', currentTechnician);

    // Get the current user ID (this is what's stored in assignedTechnicianId)
    const currentUserId = parseInt(session.user.id);

    // Build the where clause for filtering - use conditions array like dashboard
    const conditions: any[] = [];
    
    // Status filtering
    if (statusFilter) {
      if (statusFilter === 'overdue') {
        // Handle overdue requests - use exact same logic as dashboard
        conditions.push({
          status: {
            in: ['open', 'on_hold'] // Only consider active statuses as potentially overdue
          }
        });
        
        conditions.push({
          // Check for overdue based on SLA due date - same as dashboard
          formData: {
            path: ['slaDueDate'],
            lt: new Date().toISOString()
          }
        });
      } else if (statusFilter.includes(',')) {
        // Multiple statuses
        const statuses = statusFilter.split(',').map(s => s.trim()).filter(s => s !== 'overdue');
        if (statuses.length > 0) {
          conditions.push({ status: { in: statuses } });
        }
      } else if (statusFilter === 'for_approval') {
        // For "for_approval" status, only show requests with pending approvals
        // Exclude rejected approvals and requests with no approvals
        conditions.push({ status: 'for_approval' });
        conditions.push({
          approvals: {
            some: {
              status: {
                in: ['pending_approval', 'for_clarification']
              }
            }
          }
        });
      } else {
        conditions.push({ status: statusFilter });
      }
    }
    
    // Technician assignment filtering - use same logic as dashboard
    if (assignedToCurrentUser === 'true') {
      // Filter by current user's ID
      conditions.push({
        OR: [
          {
            formData: {
              path: ['assignedTechnicianId'],
              equals: currentUserId
            }
          },
          {
            formData: {
              path: ['assignedTechnicianId'],
              equals: currentUserId.toString()
            }
          }
        ]
      });
    } else if (assignedTechnicianId && assignedTechnicianId !== 'unassigned') {
      // Filter by specific technician - use same logic as dashboard
      const techId = parseInt(assignedTechnicianId);
      
      // Get technician name for the OR condition
      const technician = await prisma.technician.findFirst({
        where: { userId: techId, isActive: true },
        include: { user: true }
      });
      
      const techName = technician ? 
        (technician.displayName || `${technician.user.emp_fname} ${technician.user.emp_lname}`.trim()) : 
        '';
      
      conditions.push({
        OR: [
          {
            formData: {
              path: ['assignedTechnicianId'],
              equals: techId
            }
          },
          {
            formData: {
              path: ['assignedTechnicianId'],
              equals: techId.toString()
            }
          }
        ]
      });
    } else if (assignedTechnicianId === 'unassigned') {
      // Filter for unassigned requests
      conditions.push({
        OR: [
          {
            formData: {
              path: ['assignedTechnicianId'],
              equals: null
            }
          },
          {
            NOT: {
              formData: {
                path: ['assignedTechnicianId'],
                not: Prisma.JsonNull
              }
            }
          }
        ]
      });
    }
    
    // Department filtering (for "All Requests" view)
    if (departmentId && departmentId !== 'all') {
      conditions.push({
        user: {
          department: departmentId
        }
      });
    } else if (departmentHead && departmentHead !== 'all') {
      // Get all departments managed by this department head
      const managedDepartments = await prisma.users.findUnique({
        where: { id: parseInt(departmentHead) },
        select: {
          departmentsManaged: {
            select: { id: true }
          }
        }
      });
      
      if (managedDepartments?.departmentsManaged?.length) {
        const deptIds = managedDepartments.departmentsManaged.map(d => d.id);
        conditions.push({
          user: {
            department: { in: deptIds }
          }
        });
      }
    }
    
    // Type filtering (Service vs Incident)
    if (typeFilter && typeFilter !== 'all') {
      conditions.push({
        formData: {
          path: ['4'], // Field ID 4 is the type field
          equals: typeFilter
        }
      });
    }
    
    // Priority filtering
    if (priorityFilter && priorityFilter !== 'all') {
      conditions.push({
        formData: {
          path: ['2'], // Field ID 2 is the priority field
          string_contains: priorityFilter,
          mode: 'insensitive'
        }
      });
    }
    
    // Approval status filtering
    if (approvalFilter && approvalFilter !== 'ALL') {
      if (approvalFilter === 'approved') {
        // For approved: ALL approvals must be approved (none should be pending, rejected, or for_clarification)
        conditions.push({
          approvals: {
            every: {
              status: 'approved'
            }
          }
        });
        // Also ensure there is at least one approval
        conditions.push({
          approvals: {
            some: {}
          }
        });
      } else if (approvalFilter === 'pending_approval') {
        // For pending approval: has at least one pending AND no rejected/for_clarification AND not cancelled
        conditions.push({
          AND: [
            {
              approvals: {
                some: {
                  status: 'pending_approval'
                }
              }
            },
            {
              approvals: {
                none: {
                  status: {
                    in: ['rejected', 'for_clarification']
                  }
                }
              }
            },
            {
              status: {
                not: 'cancelled'
              }
            }
          ]
        });
      } else if (approvalFilter === 'rejected') {
        // For rejected: has at least one rejected approval
        conditions.push({
          approvals: {
            some: {
              status: 'rejected'
            }
          }
        });
      } else if (approvalFilter === 'for_clarification') {
        // For clarification: has at least one for_clarification approval
        conditions.push({
          approvals: {
            some: {
              status: 'for_clarification'
            }
          }
        });
      } else {
        // For other statuses: at least one approval with that status
        conditions.push({
          approvals: {
            some: {
              status: approvalFilter as any
            }
          }
        });
      }
    }
    
    // Created date range filtering
    if (dateFrom || dateTo) {
      const dateCondition: any = {};
      if (dateFrom) {
        dateCondition.gte = new Date(dateFrom);
      }
      if (dateTo) {
        // Add one day to include the entire "to" date
        const toDate = new Date(dateTo);
        toDate.setDate(toDate.getDate() + 1);
        dateCondition.lt = toDate;
      }
      conditions.push({
        createdAt: dateCondition
      });
    }
    
    // Due date range filtering - only include requests that have a due date
    if (dueFrom || dueTo) {
      // First, ensure due date is not null
      conditions.push({
        formData: {
          path: ['slaDueDate'],
          not: Prisma.JsonNull
        }
      });
      
      if (dueFrom) {
        conditions.push({
          formData: {
            path: ['slaDueDate'],
            gte: new Date(dueFrom).toISOString()
          }
        });
      }
      if (dueTo) {
        // Add one day to include the entire "to" date
        const dueTo_date = new Date(dueTo);
        dueTo_date.setDate(dueTo_date.getDate() + 1);
        conditions.push({
          formData: {
            path: ['slaDueDate'],
            lt: dueTo_date.toISOString()
          }
        });
      }
    }
    
    // Resolved date range filtering - only include requests that have a resolution date
    if (resolvedFrom || resolvedTo) {
      // First, ensure resolution date is not null
      conditions.push({
        formData: {
          path: ['resolution', 'resolvedAt'],
          not: Prisma.JsonNull
        }
      });
      
      if (resolvedFrom) {
        conditions.push({
          formData: {
            path: ['resolution', 'resolvedAt'],
            gte: new Date(resolvedFrom).toISOString()
          }
        });
      }
      if (resolvedTo) {
        // Add one day to include the entire "to" date
        const resolvedTo_date = new Date(resolvedTo);
        resolvedTo_date.setDate(resolvedTo_date.getDate() + 1);
        conditions.push({
          formData: {
            path: ['resolution', 'resolvedAt'],
            lt: resolvedTo_date.toISOString()
          }
        });
      }
    }
    
    // Requester (userId) filtering
    if (requesterId && requesterId !== 'all') {
      conditions.push({
        userId: parseInt(requesterId)
      });
    }
    
    // Department filtering (via user relationship)
    if (departmentId && departmentId !== 'all') {
      conditions.push({
        user: {
          userDepartment: {
            id: parseInt(departmentId)
          }
        }
      });
    }
    
    // Template filtering
    if (templateId && templateId !== 'all') {
      conditions.push({
        templateId: parseInt(templateId)
      });
    }
    
    // Service Category filtering (via template relationship)
    if (categoryId && categoryId !== 'all') {
      conditions.push({
        template: {
          categoryId: parseInt(categoryId)
        }
      });
    }
    
    // Combine all conditions using AND
    let whereClause: any = {};
    if (conditions.length > 0) {
      whereClause.AND = conditions;
    }

    console.log('🔍 DEBUG: Final whereClause:', JSON.stringify(whereClause, null, 2));
    console.log('🔍 DEBUG: Conditions array:', JSON.stringify(conditions, null, 2));

    // Add search functionality
    if (searchTerm) {
      // Note: string_contains for JSON fields in PostgreSQL is case-sensitive
      // To handle case-insensitive search, we search with both original and lowercase terms
      const lowerSearchTerm = searchTerm.toLowerCase();
      const upperSearchTerm = searchTerm.toUpperCase();
      const titleSearchTerm = searchTerm.charAt(0).toUpperCase() + searchTerm.slice(1).toLowerCase();
      
      const searchConditions: any[] = [
        // Subject field - try multiple case variations
        {
          formData: {
            path: ['8'],
            string_contains: searchTerm
          }
        },
        {
          formData: {
            path: ['8'],
            string_contains: lowerSearchTerm
          }
        },
        {
          formData: {
            path: ['8'],
            string_contains: upperSearchTerm
          }
        },
        {
          formData: {
            path: ['8'],
            string_contains: titleSearchTerm
          }
        },
        // Description field - try multiple case variations
        {
          formData: {
            path: ['9'],
            string_contains: searchTerm
          }
        },
        {
          formData: {
            path: ['9'],
            string_contains: lowerSearchTerm
          }
        },
        {
          formData: {
            path: ['9'],
            string_contains: upperSearchTerm
          }
        },
        {
          formData: {
            path: ['9'],
            string_contains: titleSearchTerm
          }
        },
        // Requester name field - try multiple case variations
        {
          formData: {
            path: ['1'],
            string_contains: searchTerm
          }
        },
        {
          formData: {
            path: ['1'],
            string_contains: lowerSearchTerm
          }
        },
        {
          formData: {
            path: ['1'],
            string_contains: upperSearchTerm
          }
        },
        {
          formData: {
            path: ['1'],
            string_contains: titleSearchTerm
          }
        }
      ];
      
      // Add ID search if numeric
      if (!isNaN(parseInt(searchTerm))) {
        searchConditions.push({
          id: parseInt(searchTerm)
        });
      }

      // Combine existing where clause with search conditions
      if (Object.keys(whereClause).length > 0) {
        whereClause = {
          AND: [
            whereClause,
            {
              OR: searchConditions
            }
          ]
        };
      } else {
        whereClause = {
          OR: searchConditions
        };
      }
    }

    console.log('Where clause:', JSON.stringify(whereClause, null, 2));

    console.log('🔍 DEBUG: About to execute query...');

    // Get requests with all data for front-end filtering
    const requests = await prisma.request.findMany({
      where: whereClause,
      include: {
        user: {
          select: {
            id: true,
            emp_fname: true,
            emp_lname: true,
            emp_email: true,
            department: true,
            emp_code: true,
            post_des: true
          }
        },
        approvals: {
          orderBy: {
            level: 'asc'
          },
          select: {
            id: true,
            level: true,
            name: true,
            status: true,
            approverId: true,
            approverName: true,
            approverEmail: true,
            sentOn: true,
            actedOn: true,
            comments: true,
            isAutoApproval: true
          }
        }
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: 100, // Get more records for front-end filtering
    });

    console.log('🔍 DEBUG: Raw requests found:', requests.length);
    console.log('🔍 DEBUG: First request (if any):', requests[0] ? {
      id: requests[0].id,
      status: requests[0].status,
      assignedTechId: (requests[0].formData as any)?.assignedTechnicianId,
      slaDueDate: (requests[0].formData as any)?.slaDueDate
    } : 'No requests');

    // ⚡ OPTIMIZATION: Batch fetch all templates and technicians in TWO queries instead of N*2 queries
    // Extract unique template IDs
    const templateIds = new Set<number>();
    requests.forEach(request => {
      const templateId = parseInt(request.templateId);
      if (!isNaN(templateId)) {
        templateIds.add(templateId);
      }
    });
    
    // Batch fetch templates
    const templates = templateIds.size > 0 
      ? await prisma.template.findMany({
          where: { id: { in: Array.from(templateIds) } },
          select: {
            id: true,
            name: true,
            type: true,
            category: { select: { name: true } }
          }
        })
      : [];
    
    // Create template lookup map
    const templateMap = new Map(templates.map(t => [t.id, t]));
    
    // Extract unique technician IDs
    const technicianIds = new Set<number>();
    requests.forEach(request => {
      const formDataObj = request.formData as Record<string, any> || {};
      const assignedTechnicianId = formDataObj.assignedTechnicianId;
      if (assignedTechnicianId) {
        const techId = parseInt(assignedTechnicianId);
        if (!isNaN(techId)) {
          technicianIds.add(techId);
        }
      }
    });
    
    // Batch fetch ALL technicians in ONE query
    const technicianData = technicianIds.size > 0 
      ? await prisma.users.findMany({
          where: { id: { in: Array.from(technicianIds) } },
          select: {
            id: true,
            emp_fname: true,
            emp_lname: true,
            emp_email: true,
            department: true,
            emp_code: true,
            post_des: true
          }
        })
      : [];
    
    // Create technician lookup map
    const technicianMap = new Map(
      technicianData.map(tech => [
        tech.id,
        {
          userId: tech.id,
          name: `${tech.emp_fname} ${tech.emp_lname}`.trim(),
          email: tech.emp_email || '',
          department: tech.department || null,
          empCode: tech.emp_code || null,
          position: tech.post_des || null,
          isActive: true
        }
      ])
    );
    
    console.log(`⚡ Batch fetched ${templates.length} templates + ${technicianData.length} technicians in 2 queries (instead of ${requests.length * 2} queries)`);

    // Enhance requests using the Maps (no database calls in the loop)
    const enhancedRequests = requests.map(request => {
      // Get template info from map
      const templateId = parseInt(request.templateId);
      const template = templateMap.get(templateId);
      const templateName = template?.name || 'Unknown Template';
      const templateType = template?.type || 'SERVICE';
      
      // Extract requester information
      const requestWithUser = request as typeof request & { 
        user?: { 
          emp_fname?: string; 
          emp_lname?: string; 
          emp_email?: string; 
        } 
      };
      
      const formDataObj = request.formData as Record<string, any> || {};
      
      const requesterName = requestWithUser.user ? 
        `${requestWithUser.user.emp_fname || ''} ${requestWithUser.user.emp_lname || ''}`.trim() : 
        (formDataObj.requesterName || 'Unknown');
      
      const requesterEmail = requestWithUser.user?.emp_email || formDataObj.requesterEmail || '';
      
      // Get technician info from map
      let assignedTechnician = null;
      const assignedTechnicianId = formDataObj.assignedTechnicianId;
      
      if (assignedTechnicianId) {
        const techId = parseInt(assignedTechnicianId);
        if (!isNaN(techId)) {
          assignedTechnician = technicianMap.get(techId) || null;
        }
      }

      // Calculate or extract due date
      const dueBy = formDataObj.dueBy || formDataObj.slaDueDate || null;

      return {
        ...request,
        templateName,
        templateType,
        type: templateType.toLowerCase(),
        categoryName: request.templateId ? 'Service Request' : 'Incident',
        formData: request.formData || {},
        requesterName,
        requesterEmail,
        assignedTechnician,
        dueBy
      };
    });

    // Get total count for pagination based on the same where clause
    const totalCount = await prisma.request.count({
      where: whereClause
    });

    console.log(`Found ${enhancedRequests.length} requests assigned to technician`);

    return NextResponse.json({
      success: true,
      requests: enhancedRequests,
      pagination: {
        page,
        limit,
        total: totalCount,
        pages: Math.ceil(totalCount / limit)
      }
    });

  } catch (error) {
    console.error('Error fetching technician requests:', error);
    return NextResponse.json(
      { 
        error: 'Failed to fetch requests',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}
