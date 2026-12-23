import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { NotificationDelivery } from '../../entities/notification-delivery.entity.js';
import {
  NotificationChannel,
  NotificationDeliveryStatus,
} from '../../common/enums/notification.enums.js';

@Injectable()
export class InAppNotificationService {
  constructor(
    @InjectRepository(NotificationDelivery)
    private readonly deliveryRepository: Repository<NotificationDelivery>,
  ) {}

  async markDelivered(deliveryId: string): Promise<NotificationDelivery> {
    const delivery = await this.deliveryRepository.findOne({
      where: { id: deliveryId },
    });

    if (!delivery) {
      throw new NotFoundException('Delivery record not found.');
    }

    if (delivery.channel !== NotificationChannel.IN_APP) {
      throw new NotFoundException('Delivery is not an in-app channel.');
    }

    delivery.status = NotificationDeliveryStatus.DELIVERED;
    delivery.deliveredAt = new Date();

    return this.deliveryRepository.save(delivery);
  }

  async markRead(
    deliveryId: string,
    userId: string,
  ): Promise<NotificationDelivery> {
    const delivery = await this.deliveryRepository.findOne({
      where: { id: deliveryId },
      relations: { notification: true },
    });

    if (!delivery) {
      throw new NotFoundException('Delivery record not found.');
    }

    if (delivery.channel !== NotificationChannel.IN_APP) {
      throw new NotFoundException('Delivery is not an in-app channel.');
    }

    if (delivery.notification.userId !== userId) {
      throw new NotFoundException('Delivery record not found.');
    }

    if (delivery.status === NotificationDeliveryStatus.CANCELLED) {
      throw new NotFoundException('Delivery record not found.');
    }

    delivery.readAt = new Date();

    return this.deliveryRepository.save(delivery);
  }
}
