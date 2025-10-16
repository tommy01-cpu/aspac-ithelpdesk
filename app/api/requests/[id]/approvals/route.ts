import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { addHistory } from '@/lib/history';
import { notifyNewApprover } from '@/lib/notifications';
import { prisma } from '@/lib/prisma';

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const requestId = parseInt(params.id);
    
    if (isNaN(requestId)) {
      return NextResponse.json({ error: 'Invalid request ID' }, { status: 400 });
    }

    // Get the current user
    const currentUser = await prisma.users.findFirst({
      where: { emp_email: session.user.email },
    });

    if (!currentUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Get all approvals for this request with proper user lookup
    const approvals = await prisma.requestApproval.findMany({
      where: {
        requestId: requestId
      },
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
        level: 'asc'
      }
    });

    // Helper: format Date that's already in Philippine time (no timezone conversion needed)
    const formatStoredPhilippineTime = (d: Date) => {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const hour = String(d.getHours()).padStart(2, '0');
      const minute = String(d.getMinutes()).padStart(2, '0');
      const second = String(d.getSeconds()).padStart(2, '0');
      return `${year}-${month}-${day} ${hour}:${minute}:${second}`;
    };

    // Format the approvals data - ONLY use approverId to get user data from users table
    const formattedApprovals = await Promise.all(
      approvals.map(async (approval: any) => {
        let userData = {
          name: 'Unknown Approver',
          email: ''
        };
        
        // Only use approverId to get user data - ignore stored approverName/approverEmail
        if (approval.approverId) {
          if (approval.approver) {
            // Use the included approver relation
            userData = {
              name: `${approval.approver.emp_fname} ${approval.approver.emp_lname}`,
              email: approval.approver.emp_email
            };
          } else {
            // If approver relation is null, do a direct lookup using approverId
            console.log(`Looking up user data for approverId ${approval.approverId}`);
            try {
              const user = await prisma.users.findUnique({
                where: { id: approval.approverId },
                select: {
                  emp_fname: true,
                  emp_lname: true,
                  emp_email: true
                }
              });
              
              if (user) {
                userData = {
                  name: `${user.emp_fname} ${user.emp_lname}`,
                  email: user.emp_email || ''
                };
              } else {
                console.warn(`User not found for approverId ${approval.approverId}`);
                // Keep default unknown values - don't use stored data
              }
            } catch (error) {
              console.error(`Error looking up user for approverId ${approval.approverId}:`, error);
              // Keep default unknown values - don't use stored data
            }
          }
        }
        // If no approverId, keep default unknown values - don't use stored data

        return {
          id: approval.id.toString(),
          level: approval.level,
          levelName: approval.name || `Level ${approval.level}`,
          approverId: approval.approverId,
          approverName: userData.name,
          approverEmail: userData.email,
          // Also include the approver relation object for frontend compatibility
          approver: approval.approverId && userData.name !== 'Unknown Approver' ? {
            emp_fname: userData.name.split(' ')[0] || '',
            emp_lname: userData.name.split(' ').slice(1).join(' ') || '',
            emp_email: userData.email
          } : null,
          status: approval.status,
          sentOn: approval.sentOn ? formatStoredPhilippineTime(approval.sentOn) : null,
          actedOn: approval.actedOn ? formatStoredPhilippineTime(approval.actedOn) : null,
          comments: approval.comments
        };
      })
    );

    return NextResponse.json({ 
      success: true,
      approvals: formattedApprovals 
    });

  } catch (error) {
    console.error('Error fetching request approvals:', error);
    return NextResponse.json(
      { error: 'Failed to fetch request approvals' },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const requestId = parseInt(params.id);
    
    if (isNaN(requestId)) {
      return NextResponse.json({ error: 'Invalid request ID' }, { status: 400 });
    }

    const { users } = await request.json();

    if (!users || !Array.isArray(users) || users.length === 0) {
      return NextResponse.json({ error: 'No users provided' }, { status: 400 });
    }

    // Validate that all users have isServiceApprover flag set to true
    const userIds = users.map(u => u.userId);
    const validApprovers = await prisma.users.findMany({
      where: {
        id: { in: userIds },
        isServiceApprover: true,
        emp_status: 'active'
      },
      select: {
        id: true,
        emp_fname: true,
        emp_lname: true,
        emp_email: true
      }
    });

    // Check if all provided users are valid approvers
    const validApproverIds = validApprovers.map(a => a.id);
    const invalidUsers = users.filter(u => !validApproverIds.includes(u.userId));
    
    if (invalidUsers.length > 0) {
      const invalidNames = invalidUsers.map(u => u.name).join(', ');
      return NextResponse.json({ 
        error: `The following users are not authorized as approvers: ${invalidNames}. Only users with approver access can be added.` 
      }, { status: 400 });
    }

    // Get the current user
    const currentUser = await prisma.users.findFirst({
      where: { emp_email: session.user.email },
    });

    if (!currentUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Verify that the request exists
  const existingRequest = await prisma.request.findUnique({
      where: { id: requestId }
    });

    if (!existingRequest) {
      return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    }

    // Prepare approval data
    // Create Philippine time by manually adjusting UTC
    const now = new Date();
    const philippineTime = new Date(now.getTime() + (8 * 60 * 60 * 1000));
    
    const approvalData = users.map(user => ({
      requestId: requestId,
      approverId: user.userId,
      level: user.level,
      name: user.name,
      approverEmail: user.email,
      status: 'pending_approval' as const,
      createdAt: philippineTime,
    }));

    // Create the approvals in a transaction
    const newApprovals = await prisma.$transaction(async (tx: any) => {
      // Create Philippine time by manually adjusting UTC
      const now = new Date();
      const philippineTime = new Date(now.getTime() + (8 * 60 * 60 * 1000));
      
      // Create all approvals
      const createdApprovals = await Promise.all(
        approvalData.map(async (data) => {
          const created = await tx.requestApproval.create({
            data: {
              ...data,
              status: 'pending_approval',
              createdAt: philippineTime,
              updatedAt: philippineTime,
              sentOn: philippineTime,
            },
            include: {
              approver: {
                select: {
                  emp_fname: true,
                  emp_lname: true,
                  emp_email: true
                }
              }
            }
          });
          return created;
        })
      );

      // Log the action in request history
      await addHistory(tx as any, {
        requestId: requestId,
        action: 'Approvals Added',
        actorName: `${currentUser.emp_fname} ${currentUser.emp_lname}`,
        actorType: 'user',
        actorId: currentUser.id,
        details: `Added ${users.length} approver(s) to Level ${users[0].level}`,
      });

      // If request status is "open", change to "for_approval" and remove SLA
      if (existingRequest.status === 'open') {
        // Get current formData and remove SLA-related fields
        const currentFormData = (existingRequest.formData as any) || {};
        
        // Remove all SLA-related fields from formData
        const updatedFormData = { ...currentFormData };
        delete updatedFormData.slaId;
        delete updatedFormData.slaStop;
        delete updatedFormData.slaHours;
        delete updatedFormData.slaSource;
        delete updatedFormData.slaDueDate;
        delete updatedFormData.slaStartAt;
        delete updatedFormData.assignedDate;
        delete updatedFormData.remainingSla;
        delete updatedFormData.slaResumedAt;
        delete updatedFormData.slaStoppedAt;
        delete updatedFormData.slaStopReason;
        delete updatedFormData.slaCalculatedAt;
        delete updatedFormData.assignedTechnicianId;
        delete updatedFormData.assignedTechnicianEmail;
        
        // Update status to for_approval and update formData
        await tx.request.update({
          where: { id: requestId },
          data: {
            status: 'for_approval',
            formData: updatedFormData,
            updatedAt: philippineTime
          }
        });

        // Log the status change
        await addHistory(tx as any, {
          requestId: requestId,
          action: 'Status Changed',
          actorName: `${currentUser.emp_fname} ${currentUser.emp_lname}`,
          actorType: 'user',
          actorId: currentUser.id,
          details: `Status changed from Open to For Approval due to adding approvers. SLA timers removed.`,
        });
      }

      return createdApprovals;
    });

    // 📧 Send notifications (email + in-app) to newly added approvers
    try {
      console.log(`📧 Sending notifications to ${newApprovals.length} newly added approver(s)...`);
      
      // Send notification to each newly added approver using the clean notification function
      const notificationPromises = newApprovals.map(async (approval: any) => {
        try {
          if (!approval.approverId) {
            console.warn(`Cannot send notification - no approver ID found for approval ${approval.id}`);
            return { success: false, email: 'unknown', error: 'No approver ID' };
          }

          // The notifyNewApprover function handles both email and in-app notifications
          const result = await notifyNewApprover(
            requestId,
            {
              id: approval.approverId,
              emp_email: approval.approver.emp_email,
              emp_fname: approval.approver.emp_fname,
              emp_lname: approval.approver.emp_lname,
            },
            approval.level
          );

          if (result) {
            console.log(`✅ Notification sent successfully to ${approval.approver.emp_fname} ${approval.approver.emp_lname} (${approval.approver.emp_email})`);
            return { success: true, email: approval.approver.emp_email };
          } else {
            console.error(`❌ Failed to send notification to ${approval.approver.emp_fname} ${approval.approver.emp_lname} (${approval.approver.emp_email})`);
            return { success: false, email: approval.approver.emp_email, error: 'Notification sending failed' };
          }

        } catch (error) {
          console.error(`❌ Error sending notification to approver ${approval.id}:`, error);
          return { 
            success: false, 
            email: approval.approver?.emp_email || 'unknown', 
            error: error instanceof Error ? error.message : 'Unknown error' 
          };
        }
      });

      const notificationResults = await Promise.allSettled(notificationPromises);
      const successfulNotifications = notificationResults.filter(result => 
        result.status === 'fulfilled' && result.value.success
      ).length;

      console.log(`📊 Notification summary: ${successfulNotifications}/${newApprovals.length} notifications sent successfully`);

    } catch (notificationError) {
      console.error('❌ Error in notification process:', notificationError);
      // Don't fail the approval addition if notifications fail
    }

    // Format the response with actual user data (name and email only)
    const formattedApprovals = newApprovals.map((approval: any) => ({
      id: approval.id.toString(),
      level: approval.level,
      levelName: approval.name || `Level ${approval.level}`,
      approverId: approval.approverId,
      approverName: approval.approver 
        ? `${approval.approver.emp_fname} ${approval.approver.emp_lname}`
        : 'Unknown Approver',
      approverEmail: approval.approver?.emp_email || '',
      status: approval.status,
      actedOn: approval.actedOn ? approval.actedOn.toISOString() : null,
      comments: approval.comments
    }));

    return NextResponse.json({ 
      success: true,
      message: `Successfully added ${newApprovals.length} approver(s)`,
      approvals: formattedApprovals
    });

  } catch (error) {
    console.error('Error adding request approvals:', error);
    return NextResponse.json(
      { error: 'Failed to add request approvals' },
      { status: 500 }
    );
  }
}
