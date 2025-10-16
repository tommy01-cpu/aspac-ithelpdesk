export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { addHistory } from '@/lib/history';

// DELETE - Remove SLA from request (when status changes from open back to for_approval)
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    
    if (!session?.user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const requestId = parseInt(params.id);

    if (isNaN(requestId)) {
      return NextResponse.json(
        { error: 'Invalid request ID' },
        { status: 400 }
      );
    }

    // Get current request
    const currentRequest = await prisma.request.findUnique({
      where: { id: requestId }
    });

    if (!currentRequest) {
      return NextResponse.json(
        { error: 'Request not found' },
        { status: 404 }
      );
    }

    // Get current formData and remove SLA-related fields
    const currentFormData = (currentRequest.formData as any) || {};
    const updatedFormData = { ...currentFormData };
    
    // Remove all SLA-related fields
    delete updatedFormData.slaId;
    delete updatedFormData.slaStop;
    delete updatedFormData.slaHours;
    delete updatedFormData.slaSource;
    delete updatedFormData.slaDueDate;
    delete updatedFormData.slaStartAt;
    delete updatedFormData.remainingSla;
    delete updatedFormData.slaResumedAt;
    delete updatedFormData.slaStoppedAt;
    delete updatedFormData.slaStopReason;
    delete updatedFormData.slaCalculatedAt;

    // Update request with cleaned formData
    const updatedRequest = await prisma.request.update({
      where: { id: requestId },
      data: {
        formData: updatedFormData
      }
    });

    // Add history entry
    await addHistory(prisma, {
      requestId: requestId,
      action: 'SLA Removed',
      details: 'SLA timers removed as request status changed from Open to For Approval',
      actorId: parseInt(session.user.id),
      actorName: session.user.name || 'Unknown User',
      actorType: 'technician'
    });

    console.log(`✅ SLA removed from request ${requestId}`);

    return NextResponse.json({
      success: true,
      message: 'SLA removed successfully'
    });

  } catch (error) {
    console.error('Error removing SLA:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to remove SLA' },
      { status: 500 }
    );
  }
}
