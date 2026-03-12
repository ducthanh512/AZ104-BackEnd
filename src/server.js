const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const { v4: uuidv4 } = require('uuid');
const { TableClient } = require('@azure/data-tables');

const app = express();
const port = process.env.PORT || 3000;

// Read connection string from environment variable. Never commit secrets.
const connectionString = process.env.AZURE_TABLES_CONNECTION_STRING;
const tableName = process.env.TASKS_TABLE_NAME || 'Tasks';

const tableClient = TableClient.fromConnectionString(connectionString, tableName);

app.use(cors());
app.use(express.json());
app.use(morgan('dev'));

const PARTITION_KEY = 'default';

// Get all tasks
app.get('/api/tasks', async (req, res) => {
  try {
    const tasks = [];
    const entities = tableClient.listEntities({
      queryOptions: {
        filter: `PartitionKey eq '${PARTITION_KEY}'`
      }
    });
    for await (const entity of entities) {
      tasks.push({
        id: entity.rowKey,
        title: entity.title,
        completed: entity.completed === true
      });
    }
    res.json(tasks);
  } catch (err) {
    console.error('Error listing tasks:', err);
    res.status(500).json({ message: 'Failed to fetch tasks' });
  }
});

// Create task
app.post('/api/tasks', async (req, res) => {
  try {
    const { title } = req.body;
    if (!title || typeof title !== 'string') {
      return res.status(400).json({ message: 'Title is required' });
    }

    const id = uuidv4();
    const entity = {
      partitionKey: PARTITION_KEY,
      rowKey: id,
      title,
      completed: false
    };

    await tableClient.createEntity(entity);

    res.status(201).json({
      id,
      title,
      completed: false
    });
  } catch (err) {
    console.error('Error creating task:', err);
    res.status(500).json({ message: 'Failed to create task' });
  }
});

// Update task (title and/or completed)
app.put('/api/tasks/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { title, completed } = req.body;

    const entity = await tableClient.getEntity(PARTITION_KEY, id);

    if (typeof title === 'string') {
      entity.title = title;
    }
    if (typeof completed === 'boolean') {
      entity.completed = completed;
    }

    await tableClient.updateEntity(entity, 'Replace');

    res.json({
      id,
      title: entity.title,
      completed: entity.completed === true
    });
  } catch (err) {
    if (err.statusCode === 404) {
      return res.status(404).json({ message: 'Task not found' });
    }
    console.error('Error updating task:', err);
    res.status(500).json({ message: 'Failed to update task' });
  }
});

// Delete task
app.delete('/api/tasks/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await tableClient.deleteEntity(PARTITION_KEY, id);
    res.status(204).send();
  } catch (err) {
    if (err.statusCode === 404) {
      return res.status(404).json({ message: 'Task not found' });
    }
    console.error('Error deleting task:', err);
    res.status(500).json({ message: 'Failed to delete task' });
  }
});
app.listen(port, () => {
  console.log(`Task backend listening on port ${port}`);
});
