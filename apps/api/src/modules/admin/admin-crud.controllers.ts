import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Put } from '@nestjs/common';
import {
  assignmentDates,
  AssignmentDates,
  createUser,
  CreateUser,
  projectStatusChange,
  ProjectStatusChange,
  saveAssignment,
  SaveAssignment,
  saveProject,
  SaveProject,
  saveRoutes,
  SaveRoutes,
  saveTask,
  SaveTask,
  saveUser,
  SaveUser,
  taskOrder,
  TaskOrder,
} from '@timetrax/shared';
import { RequireCapability } from '../../common/auth/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AdminAssignmentsService } from './admin-assignments.service';
import { AdminProjectsService } from './admin-projects.service';
import { AdminUsersService } from './admin-users.service';

@RequireCapability('admin')
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @Post()
  create(@Body(new ZodValidationPipe(createUser)) body: CreateUser) {
    return this.users.create(body);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.users.get(id);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body(new ZodValidationPipe(saveUser)) body: SaveUser) {
    return this.users.update(id, body);
  }
}

@RequireCapability('admin')
@Controller('admin/assignments')
export class AdminAssignmentsController {
  constructor(private readonly assignments: AdminAssignmentsService) {}

  @Post()
  create(@Body(new ZodValidationPipe(saveAssignment)) body: SaveAssignment) {
    return this.assignments.create(body);
  }

  @Put(':projectId/:resourceId')
  update(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('resourceId') resourceId: string,
    @Body(new ZodValidationPipe(assignmentDates)) body: AssignmentDates,
  ) {
    return this.assignments.updateDates(resourceId, projectId, body);
  }

  @Delete(':projectId/:resourceId')
  @HttpCode(204)
  remove(@Param('projectId', ParseIntPipe) projectId: number, @Param('resourceId') resourceId: string) {
    return this.assignments.remove(resourceId, projectId);
  }
}

@RequireCapability('admin')
@Controller('admin')
export class AdminProjectsController {
  constructor(private readonly projects: AdminProjectsService) {}

  @Get('customers')
  customers() {
    return this.projects.customers();
  }

  @Post('projects')
  create(@Body(new ZodValidationPipe(saveProject)) body: SaveProject) {
    return this.projects.create(body);
  }

  @Get('projects/:id')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.projects.get(id);
  }

  @Put('projects/:id')
  update(@Param('id', ParseIntPipe) id: number, @Body(new ZodValidationPipe(saveProject)) body: SaveProject) {
    return this.projects.update(id, body);
  }

  @Patch('projects/:id/status')
  setStatus(@Param('id', ParseIntPipe) id: number, @Body(new ZodValidationPipe(projectStatusChange)) body: ProjectStatusChange) {
    return this.projects.setActive(id, body.active);
  }

  @Delete('projects/:id')
  @HttpCode(204)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.projects.remove(id);
  }

  @Post('projects/:id/tasks')
  addTask(@Param('id', ParseIntPipe) id: number, @Body(new ZodValidationPipe(saveTask)) body: SaveTask) {
    return this.projects.addTask(id, body);
  }

  // Before ':taskId' so "order" isn't parsed as a task id.
  @Put('projects/:id/tasks/order')
  reorder(@Param('id', ParseIntPipe) id: number, @Body(new ZodValidationPipe(taskOrder)) body: TaskOrder) {
    return this.projects.reorderTasks(id, body.taskIds);
  }

  @Put('projects/:id/tasks/:taskId')
  updateTask(
    @Param('id', ParseIntPipe) id: number,
    @Param('taskId', ParseIntPipe) taskId: number,
    @Body(new ZodValidationPipe(saveTask)) body: SaveTask,
  ) {
    return this.projects.updateTask(id, taskId, body);
  }

  @Delete('projects/:id/tasks/:taskId')
  deleteTask(@Param('id', ParseIntPipe) id: number, @Param('taskId', ParseIntPipe) taskId: number) {
    return this.projects.deleteTask(id, taskId);
  }

  @Put('projects/:id/routes')
  saveRoutes(@Param('id', ParseIntPipe) id: number, @Body(new ZodValidationPipe(saveRoutes)) body: SaveRoutes) {
    return this.projects.saveRoutes(id, body);
  }
}
