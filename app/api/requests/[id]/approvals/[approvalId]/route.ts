import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { addHistory } from '@/lib/history';
import { prisma } from '@/lib/prisma';

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string; approvalId: string } }
) {
  try {
    console.log('🗑️ DELETE approver endpoint called:', { 
      requestId: params.id, 
      approvalId: params.approvalId 
    });
    
    const session = await getServerSession(authOptions);
    
    if (!session?.user?.email) {
      console.log('❌ Unauthorized - no session');
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    console.log('👤 User from session:', session.user.email);

    const requestId = parseInt(params.id);
    const approvalId = parseInt(params.approvalId); // Parse approvalId to integer
    
    if (isNaN(requestId) || isNaN(approvalId)) {
      console.log('❌ Invalid IDs:', { requestId, approvalId });
      return NextResponse.json({ error: 'Invalid request ID or approval ID' }, { status: 400 });
    }

    console.log('📝 Parsed IDs:', { requestId, approvalId });

    // Get the current user
    const currentUser = await prisma.users.findFirst({
      where: { emp_email: session.user.email },
      include: {
        technician: true // Include technician relation to check if user is a technician
      }
    });

    console.log('🔍 Current user lookup:', {
      email: session.user.email,
      found: !!currentUser,
      hasTechnician: !!currentUser?.technician,
      technicianId: currentUser?.technician?.id
    });

    if (!currentUser) {
      console.log('❌ User not found in database');
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Verify that the user is a technician by checking if they have a record in the technician table
    if (!currentUser.technician) {
      console.log('❌ User is not a technician');
      return NextResponse.json({ error: 'Only technicians can remove approvers' }, { status: 403 });
    }

    console.log('✅ User is a technician, proceeding with deletion');

    // Verify that the request exists
    const existingRequest = await prisma.request.findUnique({
      where: { id: requestId }
    });

    if (!existingRequest) {
      return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    }

    // Get the approval to be deleted
    const approval = await prisma.requestApproval.findFirst({
      where: {
        id: approvalId,
        requestId: requestId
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

    console.log('📋 Approval lookup:', {
      approvalId,
      requestId,
      found: !!approval,
      status: approval?.status,
      approverId: approval?.approverId
    });

    if (!approval) {
      console.log('❌ Approval not found');
      return NextResponse.json({ error: 'Approval not found' }, { status: 404 });
    }

    // Check if approval can be removed (only pending ones)
    if (!['pending_approval', 'not_sent', 'for_clarification'].includes(approval.status)) {
      console.log('❌ Cannot remove - approval already acted upon:', approval.status);
      return NextResponse.json({ 
        error: 'Cannot remove approver that has already acted on the request' 
      }, { status: 400 });
    }

    console.log('✅ Approval can be deleted, proceeding...');

    // Delete the approval in a transaction
    await prisma.$transaction(async (tx: any) => {
      // Delete the approval
      await tx.requestApproval.delete({
        where: { id: approvalId }
      });

      console.log('✅ Approval deleted from database');

      // Log the action in request history
      const approverName = approval.approver 
        ? `${approval.approver.emp_fname} ${approval.approver.emp_lname}`
        : 'Unknown Approver';

      await addHistory(tx as any, {
        requestId: requestId,
        action: 'Approver Removed',
        actorName: `${currentUser.emp_fname} ${currentUser.emp_lname}`,
        actorType: 'user',
        actorId: currentUser.id,
        details: `Removed approver: ${approverName} from Level ${approval.level}`,
      });

      console.log('✅ History entry added');
    });

    console.log('✅ Transaction completed successfully');

    return NextResponse.json({ 
      success: true,
      message: 'Approver removed successfully'
    });

  } catch (error) {
    console.error('Error removing approver:', error);
    
    // Log detailed error information
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    const errorStack = error instanceof Error ? error.stack : '';
    
    console.error('Error details:', {
      message: errorMessage,
      stack: errorStack,
      params: params
    });
    
    return NextResponse.json(
      { 
        error: 'Failed to remove approver',
        details: errorMessage
      },
      { status: 500 }
    );
  }
}