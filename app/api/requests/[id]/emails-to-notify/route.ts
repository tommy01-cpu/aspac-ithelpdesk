import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only technicians can update email notifications
    if (!session.user.isTechnician) {
      return NextResponse.json({ error: 'Only technicians can update email notifications' }, { status: 403 });
    }

    const body = await request.json();
    const { emails } = body;
    const requestId = parseInt(params.id);

    if (isNaN(requestId)) {
      return NextResponse.json({ error: 'Invalid request ID' }, { status: 400 });
    }

    // Validate emails array
    if (!Array.isArray(emails)) {
      return NextResponse.json({ error: 'Emails must be an array' }, { status: 400 });
    }

    // Get current request data
    const currentRequest = await prisma.request.findUnique({
      where: { id: requestId },
      select: {
        formData: true,
      }
    });

    if (!currentRequest) {
      return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    }

    const currentFormData = (currentRequest.formData as any) || {};
    const philippineTime = new Date();

    // Get old email list for comparison
    const oldEmails = currentFormData['10'] || [];
    const oldEmailList = Array.isArray(oldEmails) 
      ? oldEmails 
      : typeof oldEmails === 'string' && oldEmails.trim()
      ? oldEmails.split(',').map((e: string) => e.trim())
      : [];

    // Update form data with new email list
    const updatedFormData = {
      ...currentFormData,
      '10': emails, // Field 10 is E-mail Id(s) To Notify
    };

    await prisma.$transaction(async (tx) => {
      // Update the request
      await tx.request.update({
        where: { id: requestId },
        data: {
          formData: updatedFormData,
          updatedAt: philippineTime
        }
      });

      // Determine change description
      let changeDescription = '';
      if (oldEmailList.length === 0 && emails.length > 0) {
        changeDescription = `Added email notification(s): ${emails.join(', ')}`;
      } else if (oldEmailList.length > 0 && emails.length === 0) {
        changeDescription = `Removed all email notifications (was: ${oldEmailList.join(', ')})`;
      } else {
        const added = emails.filter((e: string) => !oldEmailList.includes(e));
        const removed = oldEmailList.filter((e: string) => !emails.includes(e));
        
        const changes = [];
        if (added.length > 0) changes.push(`Added: ${added.join(', ')}`);
        if (removed.length > 0) changes.push(`Removed: ${removed.join(', ')}`);
        
        changeDescription = changes.length > 0 
          ? `Email notifications updated - ${changes.join('; ')}` 
          : 'Email notifications list updated';
      }

      // Add history entry
      await tx.requestHistory.create({
        data: {
          requestId: requestId,
          action: 'Email Notifications Updated',
          actorName: session.user.name || 'Unknown User',
          details: changeDescription,
          timestamp: philippineTime,
          actorId: parseInt(session.user.id),
          metadata: {
            oldEmails: oldEmailList,
            newEmails: emails,
            updatedBy: {
              id: session.user.id,
              name: session.user.name,
              email: session.user.email
            }
          }
        }
      });
    });

    return NextResponse.json({ 
      success: true, 
      message: 'Email notifications updated successfully',
      emails: emails
    });

  } catch (error) {
    console.error('Error updating email notifications:', error);
    return NextResponse.json(
      { error: 'Failed to update email notifications' },
      { status: 500 }
    );
  }
}
