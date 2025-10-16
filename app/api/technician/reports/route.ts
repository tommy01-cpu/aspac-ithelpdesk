import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!session.user.isTechnician) {
      return NextResponse.json({ error: "Access denied. Technician access required." }, { status: 403 });
    }

    const userId = parseInt(session.user.id.toString());

    const { searchParams } = new URL(request.url);
    const fields = searchParams.get('fields')?.split(',') || [];
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    const status = searchParams.get('status')?.split(',');
    const approvalStatus = searchParams.get('approvalStatus')?.split(',');
    const searchTerm = searchParams.get('search');
    const requestType = searchParams.get('requestType');
    const mode = searchParams.get('mode');
    const priority = searchParams.get('priority');
    const departmentId = searchParams.get('departmentId');
    const requesterId = searchParams.get('requesterId');
    const serviceCategoryId = searchParams.get('serviceCategoryId');
    const templateId = searchParams.get('templateId');
    const technicianId = searchParams.get('technicianId');
    const createdTimeFrom = searchParams.get('createdTimeFrom');
    const createdTimeTo = searchParams.get('createdTimeTo');
    const dueByTimeFrom = searchParams.get('dueByTimeFrom');
    const dueByTimeTo = searchParams.get('dueByTimeTo');
    const resolvedTimeFrom = searchParams.get('resolvedTimeFrom');
    const resolvedTimeTo = searchParams.get('resolvedTimeTo');
    const searchRequestId = searchParams.get('searchRequestId');
    const searchSubject = searchParams.get('searchSubject');

    if (fields.length === 0) {
      return NextResponse.json({ error: "No fields selected" }, { status: 400 });
    }

    // Build the where clause
    const whereClause: any = {};

    // Date range filter (support both old and new parameter names)
    if (startDate || endDate || createdTimeFrom || createdTimeTo) {
      whereClause.createdAt = {};
      if (startDate || createdTimeFrom) {
        whereClause.createdAt.gte = new Date(startDate || createdTimeFrom!);
      }
      if (endDate || createdTimeTo) {
        whereClause.createdAt.lte = new Date((endDate || createdTimeTo!) + 'T23:59:59.999Z');
      }
    }

    // Status filter
    if (status && status.length > 0) {
      whereClause.status = {
        in: status
      };
    }

    // Department filter
    if (departmentId) {
      whereClause.user = {
        ...whereClause.user,
        department: departmentId
      };
    }

    // Requester filter
    if (requesterId) {
      whereClause.userId = parseInt(requesterId);
    }

    // Template filter
    if (templateId) {
      whereClause.templateId = templateId;
    }

    // Request ID search
    if (searchRequestId) {
      whereClause.id = {
        equals: parseInt(searchRequestId)
      };
    }

    // Search term filter (general search or subject search)
    if (searchTerm || searchSubject) {
      const searchValue = searchTerm || searchSubject;
      whereClause.OR = [
        {
          user: {
            emp_fname: {
              contains: searchValue,
              mode: 'insensitive'
            }
          }
        },
        {
          user: {
            emp_lname: {
              contains: searchValue,
              mode: 'insensitive'
            }
          }
        }
      ];
    }

    // Approval status filter
    if (approvalStatus && approvalStatus.length > 0) {
      whereClause.approvals = {
        some: {
          status: {
            in: approvalStatus
          }
        }
      };
    }

    // Fetch requests with necessary relations
    const requests = await prisma.request.findMany({
      where: whereClause,
      include: {
        user: {
          select: {
            id: true,
            emp_fname: true,
            emp_lname: true,
            emp_mid: true,
            department: true,
            emp_email: true
          }
        },
        approvals: {
          include: {
            approver: {
              select: {
                id: true,
                emp_fname: true,
                emp_lname: true,
                emp_email: true
              }
            }
          },
          orderBy: {
            createdAt: 'desc'
          }
        }
      },
      orderBy: {
        createdAt: 'desc'
      }
    });

    // Get templates separately
    const templateIds = Array.from(new Set(requests.map(r => r.templateId)));
    const templates = await prisma.template.findMany({
      where: {
        id: {
          in: templateIds.map(id => parseInt(id))
        }
      },
      include: {
        category: {
          select: {
            name: true
          }
        },
        slaService: {
          select: {
            id: true,
            name: true,
            description: true
          }
        }
      }
    });

    const templateMap = new Map(templates.map(t => [t.id.toString(), t]));

    // Get all unique technician IDs from formData
    const technicianIds = new Set<number>();
    requests.forEach(request => {
      try {
        const formData = typeof request.formData === 'string' ? JSON.parse(request.formData) : request.formData;
        const techId = (formData as any)?.assignedTechnicianId || (formData as any)?.technician_id;
        if (techId) {
          technicianIds.add(parseInt(techId.toString()));
        }
      } catch {
        // Ignore parsing errors
      }
    });

    // Fetch all technicians in one query
    const technicians = await prisma.users.findMany({
      where: {
        id: {
          in: Array.from(technicianIds)
        }
      },
      select: {
        id: true,
        emp_fname: true,
        emp_lname: true
      }
    });

    const technicianMap = new Map(technicians.map(t => [
      t.id, 
      `${t.emp_fname} ${t.emp_lname}`.trim()
    ]));

    // Format the data based on selected fields
    let formattedData = requests.map(request => {
      const record: any = {};
      const template = templateMap.get(request.templateId);

      fields.forEach(field => {
        switch (field) {
          case 'requestId':
            record.requestId = request.id.toString();
            break;
          case 'requestSubject':
            try {
              const formData = typeof request.formData === 'string' ? JSON.parse(request.formData) : request.formData;
              // Extract subject from formData field 8, fallback to template name (matching main reports API)
              record.requestSubject = (formData as any)?.['8'] || (formData as any)?.subject || template?.name || `Request #${request.id}`;
            } catch {
              record.requestSubject = template?.name || `Request #${request.id}`;
            }
            break;
          case 'requestDescription':
            try {
              const formData = typeof request.formData === 'string' ? JSON.parse(request.formData) : request.formData;
              // Extract description from formData field 9 (matching main reports API)
              record.requestDescription = (formData as any)?.['9'] || (formData as any)?.description || (formData as any)?.details || (formData as any)?.issueDescription || '-';
            } catch {
              record.requestDescription = '-';
            }
            break;
          case 'requestType':
            record.requestType = template?.type || 'Service';
            break;
          case 'requestStatus':
            record.requestStatus = request.status || '-';
            break;
          case 'approvalStatus':
            const latestApproval = request.approvals[0];
            record.approvalStatus = latestApproval?.status || 'N/A';
            break;
          case 'mode':
            try {
              const formData = typeof request.formData === 'string' ? JSON.parse(request.formData) : request.formData;
              record.mode = (formData as any)?.mode || 'Online';
            } catch {
              record.mode = 'Online';
            }
            break;
          case 'requester':
            const fullName = [
              request.user.emp_fname,
              request.user.emp_mid,
              request.user.emp_lname
            ].filter(Boolean).join(' ');
            record.requester = fullName || '-';
            break;
          case 'department':
            record.department = request.user.department || '-';
            break;
          case 'createdTime':
            record.createdTime = request.createdAt;
            break;
          case 'dueByTime':
            // Calculate due time based on SLA if available
            try {
              const formData = typeof request.formData === 'string' ? JSON.parse(request.formData) : request.formData;
              record.dueByTime = (formData as any)?.dueBy || (formData as any)?.slaDueDate || null;
            } catch {
              record.dueByTime = null;
            }
            break;
          case 'resolvedTime':
            try {
              const formData = typeof request.formData === 'string' ? JSON.parse(request.formData) : request.formData;
              record.resolvedTime = (formData as any)?.resolution?.resolvedAt || null;
            } catch {
              record.resolvedTime = null;
            }
            break;
          case 'priority':
            try {
              const formData = typeof request.formData === 'string' ? JSON.parse(request.formData) : request.formData;
              // Extract priority from formData field 2, matching main reports API
              let priority = 'Medium'; // Default value
              if ((formData as any)?.['2']) {
                priority = (formData as any)['2'];
              } else if ((formData as any)?.priority) {
                priority = (formData as any).priority;
              } else {
                // Try to find priority in any field that might contain it
                const priorityFields = Object.keys(formData || {}).filter(key => 
                  key.toLowerCase().includes('priority') ||
                  String((formData as any)[key]).toLowerCase().match(/^(low|medium|high|critical)$/i)
                );
                if (priorityFields.length > 0) {
                  priority = (formData as any)[priorityFields[0]];
                }
              }
              record.priority = priority;
            } catch {
              record.priority = 'Medium';
            }
            break;
          case 'technician':
            try {
              const formData = typeof request.formData === 'string' ? JSON.parse(request.formData) : request.formData;
              const techId = (formData as any)?.assignedTechnicianId || (formData as any)?.technician_id;
              
              if (techId) {
                const technicianName = technicianMap.get(parseInt(techId.toString()));
                record.technician = technicianName || 'Unassigned';
              } else {
                record.technician = 'Unassigned';
              }
            } catch {
              record.technician = 'Unassigned';
            }
            break;
          case 'serviceCategory':
            try {
              const formData = typeof request.formData === 'string' ? JSON.parse(request.formData) : request.formData;
              record.serviceCategory = (formData as any)?.category || template?.category?.name || '-';
            } catch {
              record.serviceCategory = template?.category?.name || '-';
            }
            break;
          case 'requestTemplate':
            record.requestTemplate = template?.name || '-';
            break;
          case 'sla':
            // Get SLA information from template
            record.sla = template?.slaService?.name || 'Standard SLA';
            break;
          default:
            record[field] = '-';
        }
      });

      return record;
    });

    // Apply client-side filters for JSON-stored fields
    if (requestType) {
      formattedData = formattedData.filter(record => 
        record.requestType?.toLowerCase() === requestType.toLowerCase()
      );
    }

    if (mode) {
      formattedData = formattedData.filter(record => 
        record.mode?.toLowerCase() === mode.toLowerCase()
      );
    }

    if (priority) {
      formattedData = formattedData.filter(record => 
        record.priority?.toLowerCase() === priority.toLowerCase()
      );
    }

    if (technicianId) {
      if (technicianId === 'unassigned') {
        // Filter for unassigned requests
        formattedData = formattedData.filter(record => 
          !record.technician || record.technician === 'Unassigned' || record.technician.trim() === ''
        );
      } else {
        // Filter by specific technician ID
        formattedData = formattedData.filter(record => 
          record.technician && record.technician.toString() === technicianId.toString()
        );
      }
    }

    if (serviceCategoryId) {
      formattedData = formattedData.filter(record => 
        record.serviceCategory?.toString() === serviceCategoryId.toString()
      );
    }

    // Date range filters for due by and resolved times
    if (dueByTimeFrom) {
      const fromDate = new Date(dueByTimeFrom);
      formattedData = formattedData.filter(record => 
        record.dueByTime && new Date(record.dueByTime) >= fromDate
      );
    }

    if (dueByTimeTo) {
      const toDate = new Date(dueByTimeTo + 'T23:59:59.999Z');
      formattedData = formattedData.filter(record => 
        record.dueByTime && new Date(record.dueByTime) <= toDate
      );
    }

    if (resolvedTimeFrom) {
      const fromDate = new Date(resolvedTimeFrom);
      formattedData = formattedData.filter(record => 
        record.resolvedTime && new Date(record.resolvedTime) >= fromDate
      );
    }

    if (resolvedTimeTo) {
      const toDate = new Date(resolvedTimeTo + 'T23:59:59.999Z');
      formattedData = formattedData.filter(record => 
        record.resolvedTime && new Date(record.resolvedTime) <= toDate
      );
    }

    return NextResponse.json({
      records: formattedData,
      total: formattedData.length
    });

  } catch (error) {
    console.error("Error generating report:", error);
    return NextResponse.json(
      { error: "Failed to generate report" },
      { status: 500 }
    );
  }
}
